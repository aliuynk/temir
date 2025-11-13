package main

import (
	"fmt"
	"log"
	"net/http"
	"time"

	"github.com/gin-gonic/gin"
)

type runRequest struct {
	RunID         string                 `json:"runId" binding:"required"`
	InstallID     string                 `json:"installId" binding:"required"`
	HelperID      string                 `json:"helperId" binding:"required"`
	HelperVersion string                 `json:"helperVersion" binding:"required"`
	Source        string                 `json:"source" binding:"required"`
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

		log.Printf(
			"Received run request runId=%s helper=%s@%s install=%s source=%s",
			req.RunID,
			req.HelperID,
			req.HelperVersion,
			req.InstallID,
			req.Source,
		)

		receiptURL := fmt.Sprintf("https://host-agent.local/receipts/%s", req.RunID)

		c.JSON(http.StatusOK, runResponse{
			Status: "ok",
			Outputs: map[string]interface{}{
				"echo":   req.Inputs,
				"source": req.Source,
			},
			ReceiptID:  fmt.Sprintf("rcpt_%s", req.RunID),
			ReceiptURL: receiptURL,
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
