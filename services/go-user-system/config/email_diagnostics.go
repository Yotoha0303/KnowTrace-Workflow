package config

import (
	"log/slog"
	"strings"
)

// LogValue describes the effective email configuration without logging values.
func (c EmailConfig) LogValue() slog.Value {
	provider := c.EffectiveProvider()
	switch provider {
	case "", "smtp", "brevo", "resend", "sendgrid":
	default:
		provider = "invalid"
	}
	return slog.GroupValue(
		slog.String("provider", provider),
		slog.Bool("configured", c.Configured()),
		slog.Bool("api_key_present", strings.TrimSpace(c.APIKey) != ""),
		slog.Bool("from_present", c.EffectiveFrom() != ""),
		slog.Bool("public_base_url_present", strings.TrimSpace(c.PublicBaseURL) != ""),
	)
}
