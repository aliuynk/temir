package main

import (
	"bytes"
	"context"
	"crypto/ed25519"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"net/url"
	"os"
	"strconv"
	"sync"
	"time"

	"github.com/Kayrakan/temir/apps/host-agent/pkg/api"
	"github.com/gin-gonic/gin"
	"github.com/golang-jwt/jwt/v5"
	"github.com/google/uuid"
	"github.com/prometheus/client_golang/prometheus"
	"github.com/prometheus/client_golang/prometheus/promhttp"
	"strings"
)

var (
	logger = slog.New(slog.NewJSONHandler(os.Stdout, &slog.HandlerOptions{
		Level: slog.LevelInfo,
	}))

	runsStarted = prometheus.NewCounterVec(
		prometheus.CounterOpts{
			Name: "temir_host_runs_started_total",
			Help: "Runs received by the host agent",
		},
		[]string{"helper_id", "source", "surface", "host_id"},
	)
	runsSucceeded = prometheus.NewCounterVec(
		prometheus.CounterOpts{
			Name: "temir_host_runs_succeeded_total",
			Help: "Runs that completed successfully at the host agent",
		},
		[]string{"helper_id", "source", "surface", "host_id"},
	)
	runsFailed = prometheus.NewCounterVec(
		prometheus.CounterOpts{
			Name: "temir_host_runs_failed_total",
			Help: "Runs that failed at the host agent",
		},
		[]string{"helper_id", "source", "surface", "host_id", "reason"},
	)
	n8nLatencyMs = prometheus.NewHistogramVec(
		prometheus.HistogramOpts{
			Name:    "temir_host_integration_latency_ms",
			Help:    "Latency to invoke upstream integrations from the host agent",
			Buckets: prometheus.ExponentialBuckets(10, 2, 10),
		},
		[]string{"source"},
	)
)

type RunTokenClaims struct {
	HelperID          string                 `json:"helper_id"`
	Version           string                 `json:"version"`
	InstallID         string                 `json:"install_id"`
	TenantID          string                 `json:"tenant_id"`
	Surface           string                 `json:"surface"`
	AllowConnectors   []string               `json:"allow_connectors"`
	AllowDomains      []string               `json:"allow_domains"`
	DataClasses       []string               `json:"data_classes"`
	MaxBudgetMinor    int64                  `json:"max_budget_minor"`
	Currency          string                 `json:"currency"`
	MaxDurationMs     int64                  `json:"max_duration_ms"`
	MaxModelTokens    int64                  `json:"max_model_tokens"`
	RateLimitStrategy string                 `json:"rate_limit_strategy"`
	Sandbox           bool                   `json:"sandbox"`
	UserContext       map[string]interface{} `json:"user_context,omitempty"`
	jwt.RegisteredClaims
}

type jwk struct {
	Kty string `json:"kty"`
	Use string `json:"use,omitempty"`
	Crv string `json:"crv,omitempty"`
	Alg string `json:"alg,omitempty"`
	Kid string `json:"kid,omitempty"`
	X   string `json:"x,omitempty"`
}

type jwksResponse struct {
	Keys []jwk `json:"keys"`
}

type jwksCache struct {
	url       string
	token     string
	ttl       time.Duration
	client    *http.Client
	mu        sync.RWMutex
	keys      map[string]ed25519.PublicKey
	expiresAt time.Time
}

// Helper to create pointers
func ptr[T any](v T) *T {
	return &v
}

func ptrOrEmpty(v *string) string {
	if v == nil {
		return ""
	}
	return *v
}

func stringPtr(v *api.RunRequestSurface) string {
	if v == nil {
		return ""
	}
	return string(*v)
}

func requestLogger() gin.HandlerFunc {
	return func(c *gin.Context) {
		start := time.Now()
		c.Next()
		logger.Info("http_request",
			"method", c.Request.Method,
			"path", c.FullPath(),
			"status", c.Writer.Status(),
			"duration_ms", time.Since(start).Milliseconds(),
		)
	}
}

func writeError(
	c *gin.Context,
	status int,
	reason string,
	message string,
	retryable bool,
	details map[string]interface{},
) {
	var retryPtr *bool
	if retryable {
		retryPtr = ptr(true)
	}
	var detailsPtr *map[string]interface{}
	if details != nil {
		detailsPtr = &details
	}
	c.JSON(status, api.RunResponse{
		Status: ptr("error"),
		Error: &api.RunError{
			Reason:    ptr(reason),
			Message:   ptr(message),
			Retryable: retryPtr,
			Details:   detailsPtr,
		},
	})
}

// isDomainAllowed verifies the provided host against the allow_domains list
// using exact or suffix match. For long-term safety, hosts must be explicitly
// declared in helper manifests and propagated via Run Token claims.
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
			// avoid malformed
			continue
		}
		if strings.HasSuffix(host, "."+allowed) {
			return true
		}
	}
	return false
}

func main() {
	prometheus.MustRegister(runsStarted, runsSucceeded, runsFailed, n8nLatencyMs)

	jwksURL := envOrDefault("RUN_TOKEN_JWKS_URL", "http://localhost:4000/v1/internal/keys/jwks")
	jwksCacheTTL := time.Duration(mustParseInt(envOrDefault("RUN_TOKEN_JWKS_CACHE_TTL_SECONDS", "300"))) * time.Second
	internalToken := envOrDefault("INTERNAL_API_TOKEN", "dev-internal-token")
	jwks := newJwksCache(jwksURL, internalToken, jwksCacheTTL)

	gin.SetMode(gin.ReleaseMode)
	r := gin.New()
	r.Use(gin.Recovery())
	r.Use(requestLogger())

	r.GET("/health", func(c *gin.Context) {
		c.JSON(http.StatusOK, gin.H{"status": "ok"})
	})

	r.GET("/metrics", gin.WrapH(promhttp.Handler()))

	r.POST("/runs", func(c *gin.Context) {
		var req api.RunRequest
		if err := c.ShouldBindJSON(&req); err != nil {
			writeError(c, http.StatusBadRequest, "invalid_request", err.Error(), false, nil)
			return
		}

		if req.RunId == nil || req.TenantId == nil || req.Surface == nil {
			writeError(
				c,
				http.StatusBadRequest,
				"invalid_request",
				"runId, tenantId, and surface are required",
				false,
				nil,
			)
			return
		}

		hostID := envOrDefault("HOST_AGENT_ID", "host-local")
		apiBase := envOrDefault("API_BASE_URL", "http://localhost:4000")

		ctx, cancel := context.WithTimeout(c.Request.Context(), 5*time.Second)
		defer cancel()

		claims, err := verifyRunToken(ctx, jwks, req.RunToken, *req.RunId, hostID)
		if err != nil {
			logger.Warn("Run token verification failed",
				"run_id", ptrOrEmpty(req.RunId),
				"install_id", req.InstallId,
				"helper_id", req.HelperId,
				"err", err,
			)
			writeError(c, http.StatusUnauthorized, "unauthorized", "Invalid or expired run token", false, nil)
			return
		}

		// Ensure the token aligns with the request body
		if claims.InstallID != req.InstallId || claims.HelperID != req.HelperId || claims.TenantID != ptrOrEmpty(req.TenantId) {
			writeError(c, http.StatusUnauthorized, "unauthorized", "Run token does not match request payload", false, nil)
			return
		}

		if claims.Surface != stringPtr(req.Surface) {
			writeError(c, http.StatusUnauthorized, "unauthorized", "Run token surface does not match request payload", false, nil)
			return
		}

		if claims.Currency != req.Currency {
			writeError(c, http.StatusBadRequest, "invalid_request", "Currency mismatch with run token", false, nil)
			return
		}

			if claims.MaxBudgetMinor > 0 && int64(req.PriceMinor) > claims.MaxBudgetMinor {
				writeError(
					c,
					http.StatusForbidden,
					"budget_exceeded",
					fmt.Sprintf("Requested price %d exceeds max budget %d", req.PriceMinor, claims.MaxBudgetMinor),
				false,
				nil,
			)
			return
		}

		runLogger := logger.With(
			"run_id", ptrOrEmpty(req.RunId),
				"install_id", req.InstallId,
				"helper_id", req.HelperId,
				"helper_version", req.HelperVersion,
				"source", req.Source,
				"surface", stringPtr(req.Surface),
				"host_id", hostID,
			)

		runLogger.Info("Received run request")
		runsStarted.WithLabelValues(req.HelperId, string(req.Source), stringPtr(req.Surface), hostID).Inc()

		start := time.Now()
		outputs, invocationErr := invokeN8n(req, claims, hostID)
		latencyMs := float64(time.Since(start).Milliseconds())
		n8nLatencyMs.WithLabelValues(string(req.Source)).Observe(latencyMs)

		if invocationErr != nil {
			runLogger.Warn("n8n invocation failed", "err", invocationErr)
			runsFailed.WithLabelValues(req.HelperId, string(req.Source), stringPtr(req.Surface), hostID, "n8n_error").Inc()
			writeError(
				c,
				http.StatusBadGateway,
				"n8n_error",
				invocationErr.Error(),
				true,
				nil,
			)
			return
		}

		receiptPayload := buildReceiptPayload(req, outputs, hostID, time.Since(start))
		receiptID, receiptErr := registerReceipt(apiBase, receiptPayload)
		if receiptErr != nil {
			runLogger.Error("Failed to register receipt", "err", receiptErr)
			runsFailed.WithLabelValues(req.HelperId, string(req.Source), stringPtr(req.Surface), hostID, "receipt_registration_failed").Inc()
			writeError(
				c,
				http.StatusInternalServerError,
				"receipt_registration_failed",
				receiptErr.Error(),
				false,
				nil,
			)
			return
		}

		runsSucceeded.WithLabelValues(req.HelperId, string(req.Source), stringPtr(req.Surface), hostID).Inc()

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
		logger.Error("host agent server error", "err", err)
	}
}

func verifyRunToken(ctx context.Context, cache *jwksCache, tokenString string, runID string, hostID string) (*RunTokenClaims, error) {
	expectedIssuer := envOrDefault("RUN_TOKEN_ISSUER", "temir.control-plane")

	claims := &RunTokenClaims{}
	parsed, err := jwt.ParseWithClaims(
		tokenString,
		claims,
		func(token *jwt.Token) (interface{}, error) {
			if token.Method.Alg() != jwt.SigningMethodEdDSA.Alg() {
				return nil, fmt.Errorf("unexpected signing method: %v", token.Header["alg"])
			}
			kidValue, ok := token.Header["kid"].(string)
			if !ok || kidValue == "" {
				return nil, errors.New("missing kid in token header")
			}
			publicKey, err := cache.getKey(ctx, kidValue)
			if err != nil {
				return nil, fmt.Errorf("jwks lookup failed for kid %s: %w", kidValue, err)
			}
			return publicKey, nil
		},
		jwt.WithAudience("hosts"),
		jwt.WithIssuer(expectedIssuer),
	)
	if err != nil {
		return nil, err
	}

	if !parsed.Valid {
		return nil, fmt.Errorf("invalid token")
	}

	if claims.Subject != runID {
		return nil, fmt.Errorf("token subject does not match run ID")
	}

	if claims.HelperID == "" || claims.InstallID == "" || claims.TenantID == "" {
		return nil, fmt.Errorf("missing required claims")
	}

	_ = hostID

	return claims, nil
}

type n8nResponse struct {
	Status      string                 `json:"status"`
	Outputs     map[string]interface{} `json:"outputs"`
	ExecutionID string                 `json:"execution_id"`
	Summary     string                 `json:"summary"`
}

func invokeN8n(req api.RunRequest, claims *RunTokenClaims, hostID string) (map[string]interface{}, error) {
	webhookURL := envOrDefault("N8N_WEBHOOK_URL", "http://localhost:5679/webhook/run")
	signatureSecret := envOrDefault("N8N_HMAC_SECRET", "dev-n8n-hmac-secret")
	maxDuration := time.Duration(claims.MaxDurationMs) * time.Millisecond
	if maxDuration <= 0 {
		maxDuration = 30 * time.Second
	}

	parsedWebhook, err := url.Parse(webhookURL)
	if err != nil || parsedWebhook.Host == "" {
		return nil, fmt.Errorf("invalid N8N_WEBHOOK_URL: %s", webhookURL)
	}

	// Enforce domain allow-list from Run Token to prevent arbitrary egress.
	if len(claims.AllowDomains) > 0 && !isDomainAllowed(parsedWebhook.Hostname(), claims.AllowDomains) {
		return nil, fmt.Errorf("webhook domain %s not allowed by run token", parsedWebhook.Hostname())
	}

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
	httpReq.Header.Set("x-temir-run-id", ptrOrEmpty(req.RunId))
	httpReq.Header.Set("x-temir-install-id", req.InstallId)
	httpReq.Header.Set("x-temir-run-token", req.RunToken)
	httpReq.Header.Set("idempotency-key", uuid.NewString())
	deadline := time.Now().Add(maxDuration).UTC().Format(time.RFC3339)
	httpReq.Header.Set("x-temir-deadline", deadline)

	if signatureSecret != "" {
		mac := hmac.New(sha256.New, []byte(signatureSecret))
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

func registerReceipt(apiBase string, payload api.ReceiptRegistrationRequest) (string, error) {
	client, err := api.NewClientWithResponses(apiBase)
	if err != nil {
		return "", fmt.Errorf("failed to create api client: %w", err)
	}

	token := envOrDefault("INTERNAL_API_TOKEN", "dev-internal-token")
	authEditor := func(ctx context.Context, req *http.Request) error {
		req.Header.Set("x-temir-internal-token", token)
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

	receipt := map[string]interface{}{
		"schema": "temir.receipt.v1",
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

func mustParseInt(val string) int64 {
	i, err := strconv.ParseInt(val, 10, 64)
	if err != nil {
		return 0
	}
	return i
}

func newJwksCache(url string, token string, ttl time.Duration) *jwksCache {
	return &jwksCache{
		url:    url,
		token:  token,
		ttl:    ttl,
		client: &http.Client{Timeout: 5 * time.Second},
		keys:   make(map[string]ed25519.PublicKey),
	}
}

func (c *jwksCache) getKey(ctx context.Context, kid string) (ed25519.PublicKey, error) {
	c.mu.RLock()
	if key, ok := c.keys[kid]; ok && time.Now().Before(c.expiresAt) {
		c.mu.RUnlock()
		return key, nil
	}
	c.mu.RUnlock()

	if err := c.refresh(ctx); err != nil {
		return nil, err
	}

	c.mu.RLock()
	defer c.mu.RUnlock()
	key, ok := c.keys[kid]
	if !ok {
		return nil, fmt.Errorf("kid %s not found after refresh", kid)
	}
	return key, nil
}

func (c *jwksCache) refresh(ctx context.Context) error {
	c.mu.Lock()
	defer c.mu.Unlock()

	if time.Now().Before(c.expiresAt) && len(c.keys) > 0 {
		return nil
	}

	req, err := http.NewRequestWithContext(ctx, http.MethodGet, c.url, nil)
	if err != nil {
		return err
	}

	if c.token != "" {
		req.Header.Set("x-temir-internal-token", c.token)
	}

	resp, err := c.client.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		return fmt.Errorf("jwks fetch failed with status %d", resp.StatusCode)
	}

	var payload jwksResponse
	if err := json.NewDecoder(resp.Body).Decode(&payload); err != nil {
		return fmt.Errorf("failed to decode jwks: %w", err)
	}

	nextKeys := make(map[string]ed25519.PublicKey)
	for _, key := range payload.Keys {
		if key.Kty != "OKP" || key.Crv != "Ed25519" || key.X == "" || key.Kid == "" {
			continue
		}
		raw, err := base64.RawURLEncoding.DecodeString(key.X)
		if err != nil {
			continue
		}
		if len(raw) != ed25519.PublicKeySize {
			continue
		}
		nextKeys[key.Kid] = ed25519.PublicKey(raw)
	}

	if len(nextKeys) == 0 {
		return errors.New("jwks contained no usable Ed25519 keys")
	}

	c.keys = nextKeys
	c.expiresAt = time.Now().Add(c.ttl)
	return nil
}
