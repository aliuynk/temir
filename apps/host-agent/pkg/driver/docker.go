package driver

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"strings"

	"github.com/Kayrakan/temir/apps/host-agent/pkg/api"
	"github.com/Kayrakan/temir/apps/host-agent/pkg/protocol"
	"github.com/docker/docker/api/types/container"
	"github.com/docker/docker/client"
	"github.com/docker/docker/pkg/stdcopy"
)

type DockerDriver struct {
	cli *client.Client
}

func NewDockerDriver() (*DockerDriver, error) {
	cli, err := client.NewClientWithOpts(client.FromEnv, client.WithAPIVersionNegotiation())
	if err != nil {
		return nil, err
	}
	return &DockerDriver{cli: cli}, nil
}

func (d *DockerDriver) Name() string {
	return "docker-local"
}

func (d *DockerDriver) Execute(ctx context.Context, req api.RunRequest, claims *protocol.RunTokenClaims) (map[string]interface{}, error) {
	// 1. Determine Image
	image := claims.ContainerImage
	if image == "" {
		return nil, fmt.Errorf("no container image specified in run token")
	}

	// 2. Prepare Config
	env := []string{
		fmt.Sprintf("TEMIR_RUN_ID=%s", *req.RunId),
		fmt.Sprintf("TEMIR_RUN_TOKEN=%s", req.RunToken),
		fmt.Sprintf("TEMIR_INSTALL_ID=%s", req.InstallId),
		fmt.Sprintf("TEMIR_HELPER_ID=%s", req.HelperId),
		// "TEMIR_TOOL_PROXY_URL=..." // TODO: In L2 local, this might need to point to host gateway or public URL
	}
	
	// Inject inputs as env var for simple cases (or we could mount a file)
	if req.Inputs != nil {
		inputNav, _ := json.Marshal(req.Inputs)
		env = append(env, fmt.Sprintf("TEMIR_INPUTS_JSON=%s", string(inputNav)))
	}

	// 3. Pull Image (skip if exists check could be added for speed)
	// For production, we strictly pull. For dev, we might tolerate missing pull if local.
	// reader, err := d.cli.ImagePull(ctx, image, types.ImagePullOptions{})
	// if err != nil {
	// 	// Fallback: try to run even if pull failed (might be local) or return error
	// 	// return nil, fmt.Errorf("failed to pull image %s: %w", image, err)
	// } else {
	// 	defer reader.Close()
	// 	io.Copy(io.Discard, reader) // Consume output
	// }

	// 4. Create Container
	resp, err := d.cli.ContainerCreate(ctx, &container.Config{
		Image: image,
		Env:   env,
		// Tty:   false,
	}, &container.HostConfig{
		// AutoRemove: true, // We remove manually to get logs first
		Resources: container.Resources{
			Memory: 512 * 1024 * 1024, // Default 512MB for safety
			NanoCPUs: 1000000000,      // 1 CPU
		},
	}, nil, nil, fmt.Sprintf("temir-run-%s", *req.RunId))
	if err != nil {
		return nil, fmt.Errorf("failed to create container: %w", err)
	}

	containerID := resp.ID
	defer func() {
		// Cleanup: force remove container
		_ = d.cli.ContainerRemove(context.Background(), containerID, container.RemoveOptions{Force: true})
	}()

	// 5. Start
	if err := d.cli.ContainerStart(ctx, containerID, container.StartOptions{}); err != nil {
		return nil, fmt.Errorf("failed to start container: %w", err)
	}

	// 6. Wait
	statusCh, errCh := d.cli.ContainerWait(ctx, containerID, container.WaitConditionNextExit)
	select {
	case err := <-errCh:
		if err != nil {
			return nil, fmt.Errorf("container wait error: %w", err)
		}
	case status := <-statusCh:
		if status.StatusCode != 0 {
			// Capture stderr for debugging (simplified)
			return nil, fmt.Errorf("container exited with non-zero status: %d", status.StatusCode)
		}
	case <-ctx.Done():
		return nil, ctx.Err()
	}

	// 7. Get Logs & Parse Output
	outReader, err := d.cli.ContainerLogs(ctx, containerID, container.LogsOptions{ShowStdout: true, ShowStderr: true})
	if err != nil {
		return nil, fmt.Errorf("failed to get container logs: %w", err)
	}
	defer outReader.Close()

	var outBuf, errBuf bytes.Buffer
	_, err = stdcopy.StdCopy(&outBuf, &errBuf, outReader)
	if err != nil {
		return nil, fmt.Errorf("failed to demux logs: %w", err)
	}

	// Parse outputs
	// Strategy 1: Look for TEMIR_OUTPUTS_JSON=<base64>
	// Strategy 2: Look for TEMIR_OUTPUTS_BEGIN / END block
	
	stdout := outBuf.String()
	outputs, parseErr := parseContainerOutputs(stdout)
	if parseErr != nil {
		// Log full stdout/stderr for debug in a real system
		return nil, fmt.Errorf("failed to parse outputs from container: %w", parseErr)
	}

	return outputs, nil
}

func parseContainerOutputs(logs string) (map[string]interface{}, error) {
	lines := strings.Split(logs, "\n")
	
	// Scan for Base64 single line first (efficient)
	for _, line := range lines {
		if strings.HasPrefix(line, "TEMIR_OUTPUTS_JSON=") {
			b64 := strings.TrimPrefix(line, "TEMIR_OUTPUTS_JSON=")
			data, err := base64.StdEncoding.DecodeString(b64)
			if err != nil {
				return nil, fmt.Errorf("invalid base64 outputs: %w", err)
			}
			var out map[string]interface{}
			if err := json.Unmarshal(data, &out); err != nil {
				return nil, fmt.Errorf("invalid json in outputs: %w", err)
			}
			return out, nil
		}
	}
	
	// Scan for Block
	var inBlock bool
	var jsonLines []string
	for _, line := range lines {
		trimmed := strings.TrimSpace(line)
		if trimmed == "TEMIR_OUTPUTS_BEGIN" {
			inBlock = true
			continue
		}
		if trimmed == "TEMIR_OUTPUTS_END" {
			inBlock = false
			break
		}
		if inBlock {
			jsonLines = append(jsonLines, line)
		}
	}

	if len(jsonLines) > 0 {
		jsonStr := strings.Join(jsonLines, "\n")
		var out map[string]interface{}
		if err := json.Unmarshal([]byte(jsonStr), &out); err != nil {
			return nil, fmt.Errorf("invalid json block: %w", err)
		}
		return out, nil
	}

	return nil, fmt.Errorf("no outputs found in container logs")
}
