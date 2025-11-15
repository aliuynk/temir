package main

import (
	"bytes"
	"encoding/json"
	"fmt"
	"log"
	"net/http"
	"os"
	"time"

	"github.com/gin-gonic/gin"
)

type runRequest struct {
	RunID         string                 `json:"runId" binding:"required"`
	InstallID     string                 `json:"installId" binding:"required"`
	HelperID      string                 `json:"helperId" binding:"required"`
	HelperVersion string                 `json:"helperVersion" binding:"required"`
	Source        string                 `json:"source" binding:"required"`
	TenantID      string                 `json:"tenantId" binding:"required"`
	Surface       string                 `json:"surface" binding:"required"`
	PriceMinor    int64                  `json:"priceMinor" binding:"required"`
	Currency      string                 `json:"currency" binding:"required"`
	Inputs        map[string]interface{} `json:"inputs"`
	Metadata      map[string]interface{} `json:"metadata"`
	RunToken      string                 `json:"runToken" binding:"required"`
}

type runError struct {
	Reason    string                 `json:"reason"`
	Message   string                 `json:"message"`
	Retryable bool                   `json:"retryable,omitempty"`
	Details   map[string]interface{} `json:"details,omitempty"`
}

type runResponse struct {
	Status     string                 `json:"status"`
	Outputs    map[string]interface{} `json:"outputs,omitempty"`
	ReceiptID  string                 `json:"receiptId,omitempty"`
	ReceiptURL string                 `json:"receiptUrl,omitempty"`
	HostID     string                 `json:"hostId,omitempty"`
	Error      *runError              `json:"error,omitempty"`
}

func main() {
	r := gin.Default()

	r.GET("/health", func(c *gin.Context) {
		c.JSON(http.StatusOK, gin.H{"status": "ok"})
	})

	r.POST("/runs", func(c *gin.Context) {
		var req runRequest
		if err := c.ShouldBindJSON(&req); err != nil {
			c.JSON(http.StatusBadRequest, runResponse{
				Status: "error",
				Error: &runError{
					Reason:  "invalid_request",
					Message: err.Error(),
				},
			})
			return
		}

		start := time.Now()
		log.Printf(
			"Received run request runId=%s helper=%s@%s install=%s source=%s",
			req.RunID,
			req.HelperID,
			req.HelperVersion,
			req.InstallID,
			req.Source,
		)

		hostID := envOrDefault("HOST_AGENT_ID", "host-local")
		apiBase := envOrDefault("API_BASE_URL", "http://localhost:4000")

		outputs, err := invokeN8n(req)
		if err != nil {
			log.Printf("n8n invocation failed for run %s: %v", req.RunID, err)
			c.JSON(http.StatusBadGateway, runResponse{
				Status: "error",
				Error: &runError{
					Reason:    "n8n_error",
					Message:   err.Error(),
					Retryable: true,
				},
			})
			return
		}

		duration := time.Since(start)
		receiptPayload := buildReceiptPayload(req, outputs, hostID, duration)
		receiptID, err := registerReceipt(apiBase, receiptPayload)
		if err != nil {
			log.Printf("Failed to register receipt for run %s: %v", req.RunID, err)
			c.JSON(http.StatusInternalServerError, runResponse{
				Status: "error",
				Error: &runError{
					Reason:  "receipt_registration_failed",
					Message: err.Error(),
				},
			})
			return
		}

		c.JSON(http.StatusOK, runResponse{
			Status:     "ok",
			Outputs:    outputs,
			ReceiptID:  receiptID,
			HostID:     hostID,
			ReceiptURL: fmt.Sprintf("%s/runs/%s/receipt", apiBase, req.RunID),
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

type n8nResponse struct {
	Status      string                 `json:"status"`
	Outputs     map[string]interface{} `json:"outputs"`
	ExecutionID string                 `json:"execution_id"`
	Summary     string                 `json:"summary"`
}

func invokeN8n(req runRequest) (map[string]interface{}, error) {
	webhookURL := envOrDefault("N8N_WEBHOOK_URL", "http://localhost:5679/webhook/run")

	payload := map[string]interface{}{
		"helper": map[string]string{
			"id":      req.HelperID,
			"version": req.HelperVersion,
		},
		"run_id":     req.RunID,
		"install_id": req.InstallID,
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

type receiptRegistrationPayload struct {
	RunID        string                 `json:"runId"`
	HostID       string                 `json:"hostId"`
	Json         map[string]interface{} `json:"json"`
	PdfURL       *string                `json:"pdfUrl,omitempty"`
	SignatureAlg *string                `json:"signatureAlg,omitempty"`
	SignatureKid *string                `json:"signatureKid,omitempty"`
}

func registerReceipt(apiBase string, payload receiptRegistrationPayload) (string, error) {
	token := envOrDefault("INTERNAL_API_TOKEN", "dev-internal-token")
	body, _ := json.Marshal(payload)
	req, err := http.NewRequest(
		http.MethodPost,
		fmt.Sprintf("%s/internal/receipts", apiBase),
		bytes.NewReader(body),
	)
	if err != nil {
		return "", err
	}
	req.Header.Set("content-type", "application/json")
	req.Header.Set("x-ac-internal-token", token)

	client := &http.Client{Timeout: 15 * time.Second}
	resp, err := client.Do(req)
	if err != nil {
		return "", err
	}
	defer resp.Body.Close()
	if resp.StatusCode >= 400 {
		var respBody bytes.Buffer
		_, _ = respBody.ReadFrom(resp.Body)
		return "", fmt.Errorf("receipt registration failed: %s", respBody.String())
	}
	var parsed struct {
		ReceiptID string `json:"receiptId"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&parsed); err != nil {
		return "", err
	}
	return parsed.ReceiptID, nil
}

func buildReceiptPayload(
	req runRequest,
	outputs map[string]interface{},
	hostID string,
	duration time.Duration,
) receiptRegistrationPayload {
	start := time.Now().Add(-duration)
	inputs := req.Inputs
	if inputs == nil {
		inputs = map[string]interface{}{}
	}
	receipt := map[string]interface{}{
		"schema": "ac.receipt.v1",
		"run_id": req.RunID,
		"helper": map[string]string{
			"id":      req.HelperID,
			"version": req.HelperVersion,
		},
		"tenant_id": req.TenantID,
		"surface":   req.Surface,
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

	return receiptRegistrationPayload{
		RunID:  req.RunID,
		HostID: hostID,
		Json:   receipt,
	}
}

func envOrDefault(key, fallback string) string {
	if val := os.Getenv(key); val != "" {
		return val
	}
	return fallback
}
