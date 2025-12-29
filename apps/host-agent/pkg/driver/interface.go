package driver

import (
	"context"
	"github.com/Kayrakan/temir/apps/host-agent/pkg/api"
	"github.com/Kayrakan/temir/apps/host-agent/pkg/protocol"
)

type Driver interface {
	Name() string
	Execute(ctx context.Context, req api.RunRequest, claims *protocol.RunTokenClaims) (map[string]interface{}, error)
}
