package config

import (
	"bytes"
	"log/slog"
	"strings"
	"testing"
)

func TestValidateEmailConfig(t *testing.T) {
	tests := []struct {
		name    string
		config  EmailConfig
		wantErr bool
	}{
		{name: "unconfigured public URL only", config: EmailConfig{PublicBaseURL: "https://knowtrace.example"}},
		{name: "resend valid", config: EmailConfig{Provider: "resend", APIKey: "key", From: "no-reply@example.com", PublicBaseURL: "https://knowtrace.example"}},
		{name: "sendgrid valid", config: EmailConfig{Provider: "sendgrid", APIKey: "key", From: "KnowTrace <no-reply@example.com>", PublicBaseURL: "https://knowtrace.example"}},
		{name: "brevo valid", config: EmailConfig{Provider: "brevo", APIKey: "key", From: "KnowTrace <no-reply@example.com>", PublicBaseURL: "https://knowtrace.example"}},
		{name: "brevo missing public URL", config: EmailConfig{Provider: "brevo", APIKey: "key", From: "no-reply@example.com"}, wantErr: true},
		{name: "brevo URL with query", config: EmailConfig{Provider: "brevo", APIKey: "key", From: "no-reply@example.com", PublicBaseURL: "https://knowtrace.example?unexpected=yes"}, wantErr: true},
		{name: "brevo whitespace key", config: EmailConfig{Provider: "brevo", APIKey: " \t", From: "no-reply@example.com", PublicBaseURL: "https://knowtrace.example"}, wantErr: true},
		{name: "api missing key", config: EmailConfig{Provider: "resend", From: "no-reply@example.com", PublicBaseURL: "https://knowtrace.example"}, wantErr: true},
		{name: "api missing from", config: EmailConfig{Provider: "sendgrid", APIKey: "key", PublicBaseURL: "https://knowtrace.example"}, wantErr: true},
		{name: "unknown provider", config: EmailConfig{Provider: "other", APIKey: "key", From: "no-reply@example.com", PublicBaseURL: "https://knowtrace.example"}, wantErr: true},
		{name: "api key without provider", config: EmailConfig{APIKey: "key", From: "no-reply@example.com", PublicBaseURL: "https://knowtrace.example"}, wantErr: true},
		{name: "invalid from", config: EmailConfig{Provider: "resend", APIKey: "key", From: "not-an-email", PublicBaseURL: "https://knowtrace.example"}, wantErr: true},
		{name: "legacy smtp", config: EmailConfig{SMTPHost: "smtp.example.com", SMTPPort: 587, SMTPTLSMode: "starttls", SMTPFrom: "no-reply@example.com", PublicBaseURL: "https://knowtrace.example"}},
		{name: "explicit smtp missing host", config: EmailConfig{Provider: "smtp", From: "no-reply@example.com", PublicBaseURL: "https://knowtrace.example"}, wantErr: true},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			err := validateEmailConfig(tt.config)
			if tt.wantErr && err == nil {
				t.Fatal("expected error")
			}
			if !tt.wantErr && err != nil {
				t.Fatalf("unexpected error: %v", err)
			}
		})
	}
}

func TestEmailEnvironmentOverridesYAMLAndIgnoresUnusedSMTP(t *testing.T) {
	for _, provider := range []string{" BrEvO \n", "resend", "sendgrid"} {
		t.Run(strings.TrimSpace(provider), func(t *testing.T) {
			t.Setenv("EMAIL_PROVIDER", provider)
			t.Setenv("EMAIL_API_KEY", " fixture ")
			t.Setenv("EMAIL_FROM", " KnowTrace <no-reply@example.com> ")
			t.Setenv("AUTH_PUBLIC_BASE_URL", " https://knowtrace.example/ ")
			t.Setenv("SMTP_HOST", "smtp.example.invalid")
			t.Setenv("SMTP_PORT", "unused-invalid-port")
			t.Setenv("SMTP_FROM", "legacy@example.com")
			t.Setenv("SMTP_TLS_MODE", "unused-invalid-mode")
			cfg, err := Load(writeTempConfig(t, validConfigYAML()+"\nemail:\n  provider: smtp\n  from: yaml@example.com\n  publicBaseUrl: https://yaml.example\n"))
			if err != nil {
				t.Fatalf("API provider rejected unused SMTP settings: %v", err)
			}
			if !cfg.Email.Configured() || cfg.Email.EffectiveProvider() != strings.ToLower(strings.TrimSpace(provider)) || cfg.Email.EffectiveFrom() != "KnowTrace <no-reply@example.com>" || cfg.Email.PublicBaseURL != "https://knowtrace.example" || cfg.Email.APIKey != "fixture" {
				t.Fatal("email environment overrides or normalization were not applied")
			}
		})
	}
}

func TestSMTPPortValidationStillAppliesToSMTP(t *testing.T) {
	for _, provider := range []string{"smtp", ""} {
		t.Run("provider="+provider, func(t *testing.T) {
			t.Setenv("EMAIL_PROVIDER", provider)
			t.Setenv("SMTP_HOST", "smtp.example.invalid")
			t.Setenv("SMTP_PORT", "invalid-port-marker")
			_, err := Load(writeTempConfig(t, validConfigYAML()))
			if err == nil || !strings.Contains(err.Error(), "SMTP_PORT") || strings.Contains(err.Error(), "invalid-port-marker") {
				t.Fatal("SMTP must reject invalid ports without echoing the configured value")
			}
		})
	}
}

func TestEmailConfigurationLogContainsOnlySafeFields(t *testing.T) {
	cfg := EmailConfig{Provider: "brevo", APIKey: "fixture-private-marker", From: "private-sender@example.com", SMTPPassword: "fixture-smtp-marker", PublicBaseURL: "https://private-base.example"}
	var output bytes.Buffer
	logger := slog.New(slog.NewJSONHandler(&output, nil))
	logger.Info("email configuration", "email", cfg)
	for _, forbidden := range []string{cfg.APIKey, cfg.From, cfg.SMTPPassword, cfg.PublicBaseURL} {
		if strings.Contains(output.String(), forbidden) {
			t.Fatal("configuration log exposed a configured value")
		}
	}
	for _, required := range []string{`"provider":"brevo"`, `"configured":true`, `"api_key_present":true`, `"from_present":true`, `"public_base_url_present":true`} {
		if !strings.Contains(output.String(), required) {
			t.Fatalf("missing safe diagnostic %s", required)
		}
	}
	output.Reset()
	logger.Info("email configuration", "email", EmailConfig{Provider: "private-provider-marker"})
	if strings.Contains(output.String(), "private-provider-marker") || !strings.Contains(output.String(), `"provider":"invalid"`) || !strings.Contains(output.String(), `"configured":false`) {
		t.Fatal("invalid provider must be redacted and marked unconfigured")
	}
}
