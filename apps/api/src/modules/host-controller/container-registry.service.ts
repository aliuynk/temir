import {
  Injectable,
  Logger,
  BadRequestException,
  InternalServerErrorException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

/**
 * Container image reference with parsed components.
 */
export interface ImageReference {
  /** Full image URL (e.g., ghcr.io/org/image:tag) */
  full: string;
  /** Registry host (e.g., ghcr.io, ecr.amazonaws.com) */
  registry: string;
  /** Repository path (e.g., org/image) */
  repository: string;
  /** Image tag (e.g., v1.0.0, latest) */
  tag: string;
  /** Image digest (e.g., sha256:...) */
  digest?: string;
}

/**
 * Image metadata from registry.
 */
export interface ImageMetadata {
  /** Image reference */
  reference: ImageReference;
  /** Image digest */
  digest: string;
  /** Image size in bytes */
  sizeBytes?: number;
  /** Creation timestamp */
  createdAt?: string;
  /** Labels from image config */
  labels?: Record<string, string>;
  /** Architectures available */
  architectures?: string[];
  /** Whether the image exists */
  exists: boolean;
}

/**
 * Supported container registries.
 */
export type RegistryType = 'ghcr' | 'ecr' | 'dockerhub' | 'gcr' | 'custom';

/**
 * ContainerRegistryService handles container image validation and metadata retrieval.
 *
 * Responsibilities:
 * 1. Parse and validate image references
 * 2. Check image existence in registries
 * 3. Retrieve image metadata (digest, labels, etc.)
 * 4. Validate image meets security requirements
 *
 * Supports:
 * - GitHub Container Registry (ghcr.io)
 * - Amazon ECR (*.ecr.*.amazonaws.com)
 * - Docker Hub (docker.io)
 * - Google Container Registry (gcr.io)
 */
@Injectable()
export class ContainerRegistryService {
  private readonly logger = new Logger(ContainerRegistryService.name);

  // Registry authentication tokens (from env or secrets)
  private readonly ghcrToken?: string;
  private readonly ecrToken?: string;
  private readonly allowedRegistries: string[];
  private readonly allowPublicImages: boolean;

  constructor(private readonly config: ConfigService) {
    this.ghcrToken = this.config.get('GHCR_TOKEN');
    this.ecrToken = this.config.get('ECR_TOKEN');
    this.allowedRegistries = (this.config.get('ALLOWED_REGISTRIES') ?? 'ghcr.io,docker.io').split(',');
    this.allowPublicImages = this.config.get('ALLOW_PUBLIC_IMAGES') !== 'false';

    this.logger.log({
      msg: 'ContainerRegistryService initialized',
      allowedRegistries: this.allowedRegistries,
      allowPublicImages: this.allowPublicImages,
    });
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // Image Parsing & Validation
  // ─────────────────────────────────────────────────────────────────────────────

  /**
   * Parse a container image reference into components.
   */
  parseImageReference(image: string): ImageReference {
    // Handle digest format: image@sha256:...
    let digest: string | undefined;
    let imageWithoutDigest = image;
    
    if (image.includes('@sha256:')) {
      const splitResult = image.split('@');
      imageWithoutDigest = splitResult[0] ?? image;
      digest = splitResult[1];
    }

    // Default registry is Docker Hub
    let registry = 'docker.io';
    let repository: string;
    let tag = 'latest';

    // Check for explicit registry
    const parts = imageWithoutDigest.split('/');
    const firstPart = parts[0] ?? '';
    const secondPart = parts[1] ?? '';
    
    if (parts.length === 1) {
      // Simple image name: nginx -> docker.io/library/nginx
      repository = `library/${firstPart}`;
    } else if (parts.length === 2) {
      // Could be org/image or registry.io/image
      if (firstPart.includes('.') || firstPart.includes(':')) {
        // Has dots or port - it's a registry
        registry = firstPart;
        repository = secondPart;
      } else {
        // No dots - it's docker hub org/image
        repository = imageWithoutDigest;
      }
    } else {
      // Full path: registry.io/org/image
      registry = firstPart;
      repository = parts.slice(1).join('/');
    }

    // Extract tag
    if (repository.includes(':')) {
      const tagSplit = repository.split(':');
      repository = tagSplit[0] ?? repository;
      tag = tagSplit[1] ?? 'latest';
    }

    return {
      full: image,
      registry,
      repository,
      tag,
      digest,
    };
  }

  /**
   * Validate an image reference is allowed for execution.
   */
  validateImageReference(image: string): { valid: boolean; error?: string } {
    try {
      const ref = this.parseImageReference(image);

      // Check registry is allowed
      const isAllowed = this.allowedRegistries.some((allowed) =>
        ref.registry.includes(allowed) || allowed === '*',
      );

      if (!isAllowed) {
        return {
          valid: false,
          error: `Registry ${ref.registry} is not allowed. Allowed: ${this.allowedRegistries.join(', ')}`,
        };
      }

      // Check for dangerous tags
      if (ref.tag === 'latest' && !this.config.get('ALLOW_LATEST_TAG')) {
        return {
          valid: false,
          error: 'Tag "latest" is not allowed. Please use a specific version tag.',
        };
      }

      // Require digest for production
      if (this.config.get('REQUIRE_IMAGE_DIGEST') === 'true' && !ref.digest) {
        return {
          valid: false,
          error: 'Image digest is required. Use format: image@sha256:...',
        };
      }

      return { valid: true };
    } catch (error) {
      return {
        valid: false,
        error: `Invalid image reference: ${(error as Error).message}`,
      };
    }
  }

  /**
   * Assert an image reference is valid, throwing if not.
   */
  assertValidImage(image: string): ImageReference {
    const result = this.validateImageReference(image);
    if (!result.valid) {
      throw new BadRequestException(result.error);
    }
    return this.parseImageReference(image);
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // Registry Operations
  // ─────────────────────────────────────────────────────────────────────────────

  /**
   * Check if an image exists in the registry.
   */
  async checkImageExists(image: string): Promise<boolean> {
    const ref = this.parseImageReference(image);
    const registryType = this.getRegistryType(ref.registry);

    try {
      switch (registryType) {
        case 'ghcr':
          return this.checkGhcrImage(ref);
        case 'ecr':
          return this.checkEcrImage(ref);
        case 'dockerhub':
          return this.checkDockerHubImage(ref);
        default:
          // For custom registries, assume exists
          this.logger.warn({ msg: 'Unknown registry type, skipping existence check', registry: ref.registry });
          return true;
      }
    } catch (error) {
      this.logger.error({ msg: 'Failed to check image existence', image, error });
      return false;
    }
  }

  /**
   * Get image metadata from the registry.
   */
  async getImageMetadata(image: string): Promise<ImageMetadata> {
    const ref = this.parseImageReference(image);
    const exists = await this.checkImageExists(image);

    if (!exists) {
      return {
        reference: ref,
        digest: '',
        exists: false,
      };
    }

    // For now, return basic metadata
    // Full implementation would query registry API for manifest
    return {
      reference: ref,
      digest: ref.digest ?? '',
      exists: true,
    };
  }

  /**
   * Determine registry type from hostname.
   */
  private getRegistryType(registry: string): RegistryType {
    if (registry.includes('ghcr.io')) return 'ghcr';
    if (registry.includes('ecr') && registry.includes('amazonaws.com')) return 'ecr';
    if (registry === 'docker.io' || registry.includes('docker.io')) return 'dockerhub';
    if (registry.includes('gcr.io')) return 'gcr';
    return 'custom';
  }

  /**
   * Check GHCR image existence.
   */
  private async checkGhcrImage(ref: ImageReference): Promise<boolean> {
    const url = `https://ghcr.io/v2/${ref.repository}/manifests/${ref.tag}`;
    const headers: Record<string, string> = {
      Accept: 'application/vnd.docker.distribution.manifest.v2+json',
    };

    if (this.ghcrToken) {
      headers.Authorization = `Bearer ${this.ghcrToken}`;
    }

    try {
      const response = await fetch(url, { method: 'HEAD', headers });
      return response.ok;
    } catch {
      return false;
    }
  }

  /**
   * Check ECR image existence.
   */
  private async checkEcrImage(ref: ImageReference): Promise<boolean> {
    // ECR requires AWS SDK for proper authentication
    // For now, return true and let K8s handle pull failures
    this.logger.debug({ msg: 'ECR image check not fully implemented', image: ref.full });
    return true;
  }

  /**
   * Check Docker Hub image existence.
   */
  private async checkDockerHubImage(ref: ImageReference): Promise<boolean> {
    // Handle library images
    const repo = ref.repository.startsWith('library/')
      ? ref.repository.replace('library/', '')
      : ref.repository;

    const url = `https://hub.docker.com/v2/repositories/${repo}/tags/${ref.tag}`;

    try {
      const response = await fetch(url, { method: 'GET' });
      return response.ok;
    } catch {
      return false;
    }
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // Image Building Support
  // ─────────────────────────────────────────────────────────────────────────────

  /**
   * Generate a recommended image name for a helper.
   */
  generateImageName(helperId: string, version: string, builderTenantId: string): string {
    const baseRegistry = this.config.get('CONTAINER_REGISTRY_URL') ?? 'ghcr.io/agent-commons';
    const sanitizedId = helperId.toLowerCase().replace(/[^a-z0-9-]/g, '-');
    return `${baseRegistry}/${builderTenantId}/${sanitizedId}:${version}`;
  }

  /**
   * Get image pull secrets for a registry.
   */
  getImagePullSecrets(registry: string): string[] {
    const registryType = this.getRegistryType(registry);

    switch (registryType) {
      case 'ghcr':
        return ['ghcr-pull-secret'];
      case 'ecr':
        return ['ecr-pull-secret'];
      case 'gcr':
        return ['gcr-pull-secret'];
      default:
        return [];
    }
  }
}


