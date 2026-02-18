package main

import (
	"context"
	"crypto/ed25519"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"os"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/Kayrakan/temir/apps/host-agent/pkg/api"
	"github.com/Kayrakan/temir/apps/host-agent/pkg/driver"
	"github.com/Kayrakan/temir/apps/host-agent/pkg/protocol"
	"github.com/gin-gonic/gin"
	"github.com/golang-jwt/jwt/v5"
	"github.com/prometheus/client_golang/prometheus"
	"github.com/prometheus/client_golang/prometheus/promhttp"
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
		[]string{"helper_id", "source", "surface", "host_id", "driver"},
	)
	runsSucceeded = prometheus.NewCounterVec(
		prometheus.CounterOpts{
			Name: "temir_host_runs_succeeded_total",
			Help: "Runs that completed successfully at the host agent",
		},
		[]string{"helper_id", "source", "surface", "host_id", "driver"},
	)
	runsFailed = prometheus.NewCounterVec(
		prometheus.CounterOpts{
			Name: "temir_host_runs_failed_total",
			Help: "Runs that failed at the host agent",
		},
		[]string{"helper_id", "source", "surface", "host_id", "reason", "driver"},
	)
	executionLatencyMs = prometheus.NewHistogramVec(
		prometheus.HistogramOpts{
			Name:    "temir_host_execution_latency_ms",
			Help:    "Latency of run execution by the driver",
			Buckets: prometheus.ExponentialBuckets(10, 2, 10),
		},
		[]string{"driver"},
	)
)

const defaultInternalAPIToken = "dev-internal-token"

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

func main() {
	prometheus.MustRegister(runsStarted, runsSucceeded, runsFailed, executionLatencyMs)

	jwksURL := envOrDefault("RUN_TOKEN_JWKS_URL", "http://localhost:4000/v1/internal/keys/jwks")
	jwksCacheTTL := time.Duration(mustParseInt(envOrDefault("RUN_TOKEN_JWKS_CACHE_TTL_SECONDS", "300"))) * time.Second
	internalToken := mustInternalAPIToken("host-agent")
	jwks := newJwksCache(jwksURL, internalToken, jwksCacheTTL)

	// Initialize Driver
	driverName := envOrDefault("EXECUTION_DRIVER", "n8n")
	var execDriver driver.Driver
	var err error

	switch driverName {
	case "docker":
		execDriver, err = driver.NewDockerDriver()
		if err != nil {
			logger.Error("Failed to initialize docker driver", "err", err)
			os.Exit(1)
		}
	case "n8n":
		execDriver = driver.NewN8nDriver()
	default:
		logger.Error("Unknown execution driver", "driver", driverName)
		os.Exit(1)
	}

	logger.Info("Initialized execution driver", "driver", execDriver.Name())

	gin.SetMode(gin.ReleaseMode)
	r := gin.New()
	r.Use(gin.Recovery())
	r.Use(requestLogger())

	r.GET("/health", func(c *gin.Context) {
		c.JSON(http.StatusOK, gin.H{"status": "ok", "driver": execDriver.Name()})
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

		verifyCtx, verifyCancel := context.WithTimeout(c.Request.Context(), 5*time.Second)
		defer verifyCancel()

		claims, err := verifyRunToken(verifyCtx, jwks, req.RunToken, *req.RunId, hostID)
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
			"driver", execDriver.Name(),
		)

		runLogger.Info("Received run request")
		runsStarted.WithLabelValues(req.HelperId, string(req.Source), stringPtr(req.Surface), hostID, execDriver.Name()).Inc()

		start := time.Now()

		runCtx := c.Request.Context()
		var runCancel context.CancelFunc
		if claims.MaxDurationMs > 0 {
			runCtx, runCancel = context.WithTimeout(runCtx, time.Duration(claims.MaxDurationMs)*time.Millisecond)
			defer runCancel()
		}

		// DRIVER EXECUTION
		outputs, invocationErr := execDriver.Execute(runCtx, req, claims)

		latencyMs := float64(time.Since(start).Milliseconds())
		executionLatencyMs.WithLabelValues(execDriver.Name()).Observe(latencyMs)

		if invocationErr != nil {
			runLogger.Warn("Driver execution failed", "err", invocationErr)
			runsFailed.WithLabelValues(req.HelperId, string(req.Source), stringPtr(req.Surface), hostID, "driver_error", execDriver.Name()).Inc()
			writeError(
				c,
				http.StatusBadGateway,
				"driver_error",
				invocationErr.Error(),
				true,
				nil,
			)
			return
		}

		receiptPayload := buildReceiptPayload(req, outputs, hostID, time.Since(start), execDriver.Name())
		receiptID, receiptErr := registerReceipt(apiBase, receiptPayload, internalToken)
		if receiptErr != nil {
			runLogger.Error("Failed to register receipt", "err", receiptErr)
			runsFailed.WithLabelValues(req.HelperId, string(req.Source), stringPtr(req.Surface), hostID, "receipt_registration_failed", execDriver.Name()).Inc()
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

		runsSucceeded.WithLabelValues(req.HelperId, string(req.Source), stringPtr(req.Surface), hostID, execDriver.Name()).Inc()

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

func verifyRunToken(ctx context.Context, cache *jwksCache, tokenString string, runID string, hostID string) (*protocol.RunTokenClaims, error) {
	expectedIssuer := envOrDefault("RUN_TOKEN_ISSUER", "temir.control-plane")

	claims := &protocol.RunTokenClaims{}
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

func registerReceipt(apiBase string, payload api.ReceiptRegistrationRequest, token string) (string, error) {
	client, err := api.NewClientWithResponses(apiBase)
	if err != nil {
		return "", fmt.Errorf("failed to create api client: %w", err)
	}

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
	driverName string,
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
				"name":        "driver_execution",
				"system":      driverName,
				"duration_ms": duration.Milliseconds(),
				"summary":     fmt.Sprintf("Executed by %s", driverName),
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
			"runtime": "host-agent-go@" + driverName,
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

func isProductionEnv() bool {
	return strings.EqualFold(os.Getenv("NODE_ENV"), "production") || os.Getenv("KUBERNETES_SERVICE_HOST") != ""
}

func mustInternalAPIToken(component string) string {
	token := os.Getenv("INTERNAL_API_TOKEN")

	if isProductionEnv() {
		if token == "" {
			logger.Error("INTERNAL_API_TOKEN must be configured in production", "component", component)
			os.Exit(1)
		}
		if token == defaultInternalAPIToken {
			logger.Error(
				"INTERNAL_API_TOKEN must not use development default in production",
				"component",
				component,
			)
			os.Exit(1)
		}
		return token
	}

	if token == "" {
		logger.Warn(
			"INTERNAL_API_TOKEN is not set; using development fallback",
			"component",
			component,
			"fallback",
			defaultInternalAPIToken,
		)
		return defaultInternalAPIToken
	}

	return token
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
