package driver

import (
	"bytes"
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"net/http"
	"net/url"
	"os"
	"strings"
	"time"

	"github.com/Kayrakan/temir/apps/host-agent/pkg/api"
	"github.com/Kayrakan/temir/apps/host-agent/pkg/protocol"
	"github.com/google/uuid"
)

type N8nDriver struct {
	WebhookURL      string
	SignatureSecret string
}

func NewN8nDriver() *N8nDriver {
	return &N8nDriver{
		WebhookURL:      envOrDefault("N8N_WEBHOOK_URL", "http://localhost:5679/webhook/run"),
		SignatureSecret: envOrDefault("N8N_HMAC_SECRET", "dev-n8n-hmac-secret"),
	}
}

func (d *N8nDriver) Name() string {
	return "n8n-webhook"
}

type n8nResponse struct {
	Status      string                 `json:"status"`
	Outputs     map[string]interface{} `json:"outputs"`
	ExecutionID string                 `json:"execution_id"`
	Summary     string                 `json:"summary"`
}

func (d *N8nDriver) Execute(ctx context.Context, req api.RunRequest, claims *protocol.RunTokenClaims) (map[string]interface{}, error) {
	maxDuration := time.Duration(claims.MaxDurationMs) * time.Millisecond
	if maxDuration <= 0 {
		maxDuration = 30 * time.Second
	}

	parsedWebhook, err := url.Parse(d.WebhookURL)
	if err != nil || parsedWebhook.Host == "" {
		return nil, fmt.Errorf("invalid N8N_WEBHOOK_URL: %s", d.WebhookURL)
	}

	if len(claims.AllowDomains) > 0 && !isDomainAllowed(parsedWebhook.Hostname(), claims.AllowDomains) {
		return nil, fmt.Errorf("webhook domain %s not allowed by run token", parsedWebhook.Hostname())
	}

	payload := map[string]interface{}{
		"helper": map[string]string{
			"id":      req.HelperId,
			"version": req.HelperVersion,
		},
		"run_id":     *req.RunId,
		"install_id": req.InstallId,
		"inputs":     req.Inputs,
		"metadata":   req.Metadata,
	}

	body, _ := json.Marshal(payload)
	httpReq, err := http.NewRequestWithContext(ctx, http.MethodPost, d.WebhookURL, bytes.NewReader(body))
	if err != nil {
		return nil, err
	}
	httpReq.Header.Set("content-type", "application/json")
	httpReq.Header.Set("x-temir-run-id", ptrOrEmpty(req.RunId))
	httpReq.Header.Set("x-temir-install-id", req.InstallId)
	httpReq.Header.Set("x-temir-run-token", req.RunToken)
	httpReq.Header.Set("idempotency-key", uuid.NewString())
	
	deadline := time.Now().Add(maxDuration).UTC().Format(time.RFC3339)
	httpReq.Header.Set("x-temir-deadline", deadline)

	if d.SignatureSecret != "" {
		mac := hmac.New(sha256.New, []byte(d.SignatureSecret))
		mac.Write(body)
		signature := hex.EncodeToString(mac.Sum(nil))
		httpReq.Header.Set("x-temir-signature", fmt.Sprintf("sha256=%s", signature))
	}

	client := &http.Client{Timeout: maxDuration}
	resp, err := client.Do(httpReq)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()

	if resp.StatusCode >= 400 {
		return nil, fmt.Errorf("n8n responded with %d", resp.StatusCode)
	}

	var parsed n8nResponse
	if err := json.NewDecoder(resp.Body).Decode(&parsed); err != nil {
		return nil, err
	}

	return parsed.Outputs, nil
}

// Helpers duplicated from main (should move to utils/shared package ideally)
func envOrDefault(key, fallback string) string {
	if val := os.Getenv(key); val != "" {
		return val
	}
	return fallback
}

func isDomainAllowed(host string, allowDomains []string) bool {
	if host == "" {
		return false
	}
	host = strings.ToLower(host)
	for _, allowed := range allowDomains {
		allowed = strings.ToLower(allowed)
		if host == allowed {
			return true
		}
		if strings.HasPrefix(host, ".") {
			continue
		}
		if strings.HasSuffix(host, "."+allowed) {
			return true
		}
	}
	return false
}

func ptrOrEmpty(v *string) string {
	if v == nil {
		return ""
	}
	return *v
}
