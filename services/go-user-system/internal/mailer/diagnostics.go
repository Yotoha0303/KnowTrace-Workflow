package mailer

import (
	"errors"
	"fmt"
	"log/slog"
)

// deliveryError contains only internally selected, non-sensitive diagnostics.
// Never retain a request, response message, URL, or underlying transport error.
type deliveryError struct {
	provider     string
	category     string
	statusCode   int
	providerCode string
}

func (e *deliveryError) Error() string {
	if e.statusCode != 0 {
		return fmt.Sprintf("%s email api returned status %d (code %s)", e.provider, e.statusCode, e.providerCode)
	}
	return fmt.Sprintf("%s email api failed (%s)", e.provider, e.category)
}

// FailureLogValue is the logging boundary for all mailers, including SMTP and
// injected implementations whose errors may contain credentials or recipients.
func FailureLogValue(err error) slog.Value {
	var failure *deliveryError
	if !errors.As(err, &failure) {
		return slog.GroupValue(slog.String("category", "unknown"))
	}
	return slog.GroupValue(
		slog.String("provider", failure.provider),
		slog.String("category", failure.category),
		slog.Int("http_status", failure.statusCode),
		slog.String("provider_code", failure.providerCode),
	)
}
