package protocol

import "github.com/golang-jwt/jwt/v5"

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
	
	// L2/L3 Fields
	ExecutionLevel  string `json:"execution_level,omitempty"` // "L1", "L2", "L3"
	ContainerImage  string `json:"container_image,omitempty"`
	ResourceProfile string `json:"resource_profile,omitempty"` // "container_small", etc.
	
	jwt.RegisteredClaims
}
