package main

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"log"
	"net/http"
	"os"
	"time"

	"github.com/agent-commons/host-agent/pkg/api"
	"github.com/gin-gonic/gin"
	"github.com/golang-jwt/jwt/v5"
)

// Helper to create pointers
func ptr[T any](v T) *T {
	return &v
}

func main() {
	r := gin.Default()

	r.GET("/health", func(c *gin.Context) {
		c.JSON(http.StatusOK, gin.H{"status": "ok"})
	})

	r.POST("/runs", func(c *gin.Context) {
		var req api.RunRequest
		if err := c.ShouldBindJSON(&req); err != nil {
			c.JSON(http.StatusBadRequest, api.RunResponse{
				Status: ptr("error"),
				Error: &api.RunError{
					Reason:  ptr("invalid_request"),
					Message: ptr(err.Error()),
				},
			})
			return
		}

		// Verify Run Token
		if err := verifyRunToken(req.RunToken, *req.RunId); err != nil {
			log.Printf("Run token verification failed for run %s: %v", *req.RunId, err)
			c.JSON(http.StatusUnauthorized, api.RunResponse{
				Status: ptr("error"),
				Error: &api.RunError{
					Reason:  ptr("unauthorized"),
					Message: ptr("Invalid or expired run token"),
				},
			})
			return
		}

		// Basic validation for required execution fields
		if req.RunId == nil || req.TenantId == nil || req.Surface == nil {
			c.JSON(http.StatusBadRequest, api.RunResponse{
				Status: ptr("error"),
				Error: &api.RunError{
					Reason:  ptr("invalid_request"),
					Message: ptr("runId, tenantId, and surface are required"),
				},
			})
			return
		}

		start := time.Now()
		log.Printf(
			"Received run request runId=%s helper=%s@%s install=%s source=%s",
			*req.RunId,
			req.HelperId,
			req.HelperVersion,
			req.InstallId,
			req.Source,
		)

		hostID := envOrDefault("HOST_AGENT_ID", "host-local")
		apiBase := envOrDefault("API_BASE_URL", "http://localhost:4000")

		outputs, err := invokeN8n(req)
		if err != nil {
			log.Printf("n8n invocation failed for run %s: %v", *req.RunId, err)
			c.JSON(http.StatusBadGateway, api.RunResponse{
				Status: ptr("error"),
				Error: &api.RunError{
					Reason:    ptr("n8n_error"),
					Message:   ptr(err.Error()),
					Retryable: ptr(true),
				},
			})
			return
		}

		duration := time.Since(start)
		receiptPayload := buildReceiptPayload(req, outputs, hostID, duration)
		receiptID, err := registerReceipt(apiBase, receiptPayload)
		if err != nil {
			log.Printf("Failed to register receipt for run %s: %v", *req.RunId, err)
			c.JSON(http.StatusInternalServerError, api.RunResponse{
				Status: ptr("error"),
				Error: &api.RunError{
					Reason:  ptr("receipt_registration_failed"),
					Message: ptr(err.Error()),
				},
			})
			return
		}

		c.JSON(http.StatusOK, api.RunResponse{
			Status:    ptr("ok"),
			Outputs:   &outputs,
			ReceiptId: ptr(receiptID),
			HostId:    ptr(hostID),
			Receipt: &api.ReceiptSummary{
				ReceiptId: ptr(receiptID),
				HostId:    ptr(hostID),
				PdfUrl:    ptr(fmt.Sprintf("%s/runs/%s/receipt", apiBase, *req.RunId)),
			},
		})
	})

	s := &http.Server{
		Addr:           ":4200",
		Handler:        r,
		ReadTimeout:    15 * time.Second,
		WriteTimeout:   60 * time.Second,
		MaxHeaderBytes: 1 << 20,
	}

	if err := s.ListenAndServe(); err != nil && err != http.ErrServerClosed {
		log.Fatalf("host agent server error: %v", err)
	}
}

func verifyRunToken(tokenString string, runID string) error {
	secret := envOrDefault("RUN_TOKEN_SIGNING_SECRET", "dev-run-token-secret")
	
	token, err := jwt.Parse(tokenString, func(token *jwt.Token) (interface{}, error) {
		if _, ok := token.Method.(*jwt.SigningMethodHMAC); !ok {
			return nil, fmt.Errorf("unexpected signing method: %v", token.Header["alg"])
		}
		return []byte(secret), nil
	})

	if err != nil {
		return err
	}

	if claims, ok := token.Claims.(jwt.MapClaims); ok && token.Valid {
		// Verify subject matches runID
		if sub, ok := claims["sub"].(string); !ok || sub != runID {
			return fmt.Errorf("token subject does not match run ID")
		}
		return nil
	}

	return fmt.Errorf("invalid token claims")
}

type n8nResponse struct {
	Status      string                 `json:"status"`
	Outputs     map[string]interface{} `json:"outputs"`
	ExecutionID string                 `json:"execution_id"`
	Summary     string                 `json:"summary"`
}

func invokeN8n(req api.RunRequest) (map[string]interface{}, error) {
	webhookURL := envOrDefault("N8N_WEBHOOK_URL", "http://localhost:5679/webhook/run")

	// Map API request to n8n payload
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
	httpReq, err := http.NewRequest(http.MethodPost, webhookURL, bytes.NewReader(body))
	if err != nil {
		return nil, err
	}
	httpReq.Header.Set("content-type", "application/json")

	client := &http.Client{Timeout: 30 * time.Second}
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

func registerReceipt(apiBase string, payload api.ReceiptRegistrationRequest) (string, error) {
	client, err := api.NewClientWithResponses(apiBase)
	if err != nil {
		return "", fmt.Errorf("failed to create api client: %w", err)
	}

	token := envOrDefault("INTERNAL_API_TOKEN", "dev-internal-token")
	authEditor := func(ctx context.Context, req *http.Request) error {
		req.Header.Set("x-ac-internal-token", token)
		return nil
	}

	resp, err := client.RegisterReceiptWithResponse(context.Background(), payload, authEditor)
	if err != nil {
		return "", fmt.Errorf("failed to call register receipt: %w", err)
	}

	if resp.JSON200 != nil {
		if resp.JSON200.ReceiptId != nil {
			return *resp.JSON200.ReceiptId, nil
		}
		return "", fmt.Errorf("receipt registered but id missing")
	}

	return "", fmt.Errorf("receipt registration failed with status %d: %s", resp.StatusCode(), string(resp.Body))
}

func buildReceiptPayload(
	req api.RunRequest,
	outputs map[string]interface{},
	hostID string,
	duration time.Duration,
) api.ReceiptRegistrationRequest {
	start := time.Now().Add(-duration)
	inputs := req.Inputs
	if inputs == nil {
		inputs = map[string]interface{}{}
	}

	// We reconstruct the receipt structure to match the JSON schema expected by the API's "json" field
	// which is map[string]interface{} in the spec for flexibility, though strict schema exists.
	// The Go type for `json` field is `map[string]interface{}`.

	receipt := map[string]interface{}{
		"schema": "ac.receipt.v1",
		"run_id": *req.RunId,
		"helper": map[string]string{
			"id":      req.HelperId,
			"version": req.HelperVersion,
		},
		"tenant_id": *req.TenantId,
		"surface":   *req.Surface,
		"timestamps": map[string]string{
			"start": start.UTC().Format(time.RFC3339),
			"end":   time.Now().UTC().Format(time.RFC3339),
		},
		"inputs": inputs,
		"steps": []map[string]interface{}{
			{
				"name":        "external_flow",
				"system":      "n8n",
				"duration_ms": duration.Milliseconds(),
				"summary":     "n8n workflow execution",
			},
		},
		"result": map[string]interface{}{
			"status":  "ok",
			"outputs": outputs,
		},
		"costs": map[string]interface{}{
			"run_minor": req.PriceMinor,
			"currency":  req.Currency,
		},
		"host": map[string]string{
			"id":      hostID,
			"runtime": "host-agent-go",
		},
	}

	return api.ReceiptRegistrationRequest{
		RunId:  *req.RunId,
		HostId: hostID,
		Json:   receipt,
	}
}

func envOrDefault(key, fallback string) string {
	if val := os.Getenv(key); val != "" {
		return val
	}
	return fallback
}
