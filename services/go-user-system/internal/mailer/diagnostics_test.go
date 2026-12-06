package mailer

import (
	"context"
	"errors"
	"fmt"
	"net"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

type roundTripFunc func(*http.Request) (*http.Response, error)

func (f roundTripFunc) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }

func TestBrevoFailureDiagnostics(t *testing.T) {
	for _, tc := range []struct {
		name, body, code string
		status           int
	}{
		{"unauthorized", `{"code":"unauthorized","message":"private-marker"}`, "unauthorized", 401},
		{"invalid sender or payload", `{"code":"invalid_parameter","message":"private-marker"}`, "invalid_parameter", 400},
		{"permission denied", `{"code":"permission_denied","message":"private-marker"}`, "permission_denied", 403},
		{"rate limit", `{"code":"private-marker"}`, "unknown", 429},
		{"server error", `private-marker`, "unknown", 500},
		{"oversized body", `{"code":"` + strings.Repeat("x", 4096) + `"}`, "unknown", 400},
		{"wrong code type", `{"code":{"private-marker":true}}`, "unknown", 400},
	} {
		t.Run(tc.name, func(t *testing.T) {
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				w.WriteHeader(tc.status)
				_, _ = w.Write([]byte(tc.body))
			}))
			defer server.Close()
			m := NewAPIMailer(APIConfig{Provider: "brevo", APIKey: "fixture", From: "no-reply@example.com", BaseURL: server.URL})
			err := m.Send(context.Background(), "user@example.com", "Test", "Synthetic body")
			var failure *deliveryError
			if !errors.As(err, &failure) || failure.statusCode != tc.status || failure.providerCode != tc.code || failure.category != "http" {
				t.Fatal("incorrect HTTP failure diagnostics")
			}
			for _, s := range []string{err.Error(), FailureLogValue(err).String()} {
				if strings.Contains(s, "private-marker") || strings.Contains(s, "user@example.com") || strings.Contains(s, "fixture") {
					t.Fatal("failure diagnostics exposed private details")
				}
			}
		})
	}
}

func TestAPITransportFailuresAreSanitized(t *testing.T) {
	for _, tc := range []struct {
		name, category string
		err            error
	}{
		{"network", "network", errors.New("private-transport-marker")},
		{"deadline", "timeout", fmt.Errorf("private-transport-marker: %w", context.DeadlineExceeded)},
		{"cancel", "canceled", fmt.Errorf("private-transport-marker: %w", context.Canceled)},
		{"DNS timeout", "timeout", &net.DNSError{Err: "private-transport-marker", Name: "private-host-marker", IsTimeout: true}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			client := &http.Client{Transport: roundTripFunc(func(*http.Request) (*http.Response, error) { return nil, tc.err })}
			m := NewAPIMailer(APIConfig{Provider: "brevo", APIKey: "fixture", From: "no-reply@example.com", HTTPClient: client})
			err := m.Send(context.Background(), "user@example.com", "Test", "Synthetic body")
			var failure *deliveryError
			if !errors.As(err, &failure) || failure.category != tc.category || failure.statusCode != 0 {
				t.Fatal("incorrect transport failure category")
			}
			if strings.Contains(err.Error()+FailureLogValue(err).String(), "private-") {
				t.Fatal("transport details leaked")
			}
		})
	}
	if strings.Contains(FailureLogValue(errors.New("private-smtp-error")).String(), "private-") {
		t.Fatal("untrusted mailer error leaked")
	}
}

func TestAPIMailerDoesNotFollowRedirects(t *testing.T) {
	var forwarded bool
	target := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { forwarded = true }))
	defer target.Close()
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { http.Redirect(w, r, target.URL, http.StatusFound) }))
	defer server.Close()
	m := NewAPIMailer(APIConfig{Provider: "brevo", APIKey: "fixture", From: "no-reply@example.com", BaseURL: server.URL})
	err := m.Send(context.Background(), "user@example.com", "Test", "Synthetic body")
	if err == nil || !strings.Contains(err.Error(), "status 302") || forwarded {
		t.Fatal("redirect must fail without forwarding credentials or reporting success")
	}
	if m.client.Timeout != 10*time.Second {
		t.Fatal("production API client must retain its bounded timeout")
	}
}

func TestMailerProviderAndFromPrecedence(t *testing.T) {
	for _, provider := range []string{" BrEvO ", "smtp", ""} {
		m := New(Config{Provider: provider, APIKey: "fixture", From: "KnowTrace <no-reply@example.com>", SMTP: SMTPConfig{Host: "smtp.example.invalid", From: "legacy@example.com"}})
		if !m.Configured() {
			t.Fatal("expected configured provider")
		}
		switch m := m.(type) {
		case *APIMailer:
			if m.config.Provider != "brevo" || m.config.From != "KnowTrace <no-reply@example.com>" {
				t.Fatal("explicit API provider must win over legacy SMTP")
			}
		case *SMTPMailer:
			if m.config.From != "KnowTrace <no-reply@example.com>" {
				t.Fatal("EMAIL_FROM must win over SMTP_FROM")
			}
		default:
			t.Fatal("unexpected mailer")
		}
	}
	legacy := New(Config{SMTP: SMTPConfig{Host: "smtp.example.invalid", From: "legacy@example.com"}}).(*SMTPMailer)
	if legacy.config.From != "legacy@example.com" {
		t.Fatal("legacy SMTP_FROM fallback must remain supported")
	}
}

func TestAPIMailerRejectsInvalidInputBeforeTransport(t *testing.T) {
	client := &http.Client{Transport: roundTripFunc(func(*http.Request) (*http.Response, error) {
		t.Fatal("invalid input reached transport")
		return nil, errors.New("unexpected request")
	})}
	for _, cfg := range []APIConfig{
		{Provider: "brevo", From: "no-reply@example.com"},
		{Provider: "brevo", APIKey: "fixture", From: "invalid"},
		{Provider: "unknown-private-marker", APIKey: "fixture", From: "no-reply@example.com"},
	} {
		cfg.HTTPClient = client
		m := NewAPIMailer(cfg)
		if err := m.Send(context.Background(), "user@example.com", "Test", "Synthetic body"); err == nil || strings.Contains(err.Error(), "private-marker") {
			t.Fatal("invalid configuration must fail without leaking its values")
		}
	}
	m := NewAPIMailer(APIConfig{Provider: "brevo", APIKey: "fixture", From: "no-reply@example.com", HTTPClient: client})
	if err := m.Send(context.Background(), "invalid-recipient-marker", "Test", "Synthetic body"); err == nil || strings.Contains(err.Error(), "invalid-recipient-marker") {
		t.Fatal("invalid recipient must fail without exposing its value")
	}
	var nilMailer *APIMailer
	if err := nilMailer.Send(context.Background(), "user@example.com", "Test", "Synthetic body"); err == nil {
		t.Fatal("nil mailer must fail safely")
	}
}
