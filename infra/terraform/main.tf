# ─────────────────────────────────────────────────────────────────────────────
# Agent Commons Infrastructure
# ─────────────────────────────────────────────────────────────────────────────
#
# This is the root Terraform configuration for Agent Commons infrastructure.
# It provides modular, reusable infrastructure components for AWS deployments.
#
# Architecture Overview:
# ┌─────────────────────────────────────────────────────────────────────────┐
# │                              AWS Account                                 │
# │  ┌───────────────────────────────────────────────────────────────────┐  │
# │  │                            VPC                                     │  │
# │  │  ┌─────────────┐  ┌─────────────┐  ┌─────────────┐               │  │
# │  │  │  Public     │  │  Private    │  │  Database   │               │  │
# │  │  │  Subnets    │  │  Subnets    │  │  Subnets    │               │  │
# │  │  │  (ALB,NAT)  │  │  (EKS,Apps) │  │  (RDS,Redis)│               │  │
# │  │  └─────────────┘  └─────────────┘  └─────────────┘               │  │
# │  │                                                                    │  │
# │  │  ┌─────────────────────────────────────────────────────────────┐  │  │
# │  │  │                     EKS Cluster                              │  │  │
# │  │  │  ┌─────────┐ ┌─────────┐ ┌─────────┐ ┌─────────┐            │  │  │
# │  │  │  │  API    │ │ Worker  │ │  Web    │ │  Host   │            │  │  │
# │  │  │  │  Pods   │ │ Pods    │ │  Pods   │ │  Agent  │            │  │  │
# │  │  │  └─────────┘ └─────────┘ └─────────┘ └─────────┘            │  │  │
# │  │  └─────────────────────────────────────────────────────────────┘  │  │
# │  │                                                                    │  │
# │  │  ┌─────────────────┐  ┌─────────────────┐  ┌─────────────────┐   │  │
# │  │  │    RDS          │  │    ElastiCache  │  │      S3         │   │  │
# │  │  │  (Control+      │  │    (Redis)      │  │  (Receipts,     │   │  │
# │  │  │   Ledger DBs)   │  │                 │  │   Uploads)      │   │  │
# │  │  └─────────────────┘  └─────────────────┘  └─────────────────┘   │  │
# │  └───────────────────────────────────────────────────────────────────┘  │
# └─────────────────────────────────────────────────────────────────────────┘
#
# Usage:
#   cd infra/terraform/environments/staging
#   terraform init
#   terraform plan
#   terraform apply
#
# ─────────────────────────────────────────────────────────────────────────────

terraform {
  required_version = ">= 1.6.0"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 5.0"
    }
    kubernetes = {
      source  = "hashicorp/kubernetes"
      version = "~> 2.25"
    }
    helm = {
      source  = "hashicorp/helm"
      version = "~> 2.12"
    }
    random = {
      source  = "hashicorp/random"
      version = "~> 3.6"
    }
  }
}

# ─────────────────────────────────────────────────────────────────────────────
# Variables
# ─────────────────────────────────────────────────────────────────────────────

variable "environment" {
  description = "Environment name (staging, production)"
  type        = string
  validation {
    condition     = contains(["staging", "production"], var.environment)
    error_message = "Environment must be staging or production."
  }
}

variable "region" {
  description = "AWS region"
  type        = string
  default     = "us-east-1"
}

variable "project" {
  description = "Project name"
  type        = string
  default     = "agent-commons"
}

variable "vpc_cidr" {
  description = "VPC CIDR block"
  type        = string
  default     = "10.0.0.0/16"
}

variable "eks_cluster_version" {
  description = "EKS cluster version"
  type        = string
  default     = "1.29"
}

variable "db_instance_class" {
  description = "RDS instance class"
  type        = string
  default     = "db.t3.medium"
}

variable "redis_node_type" {
  description = "ElastiCache node type"
  type        = string
  default     = "cache.t3.micro"
}

# ─────────────────────────────────────────────────────────────────────────────
# Local Values
# ─────────────────────────────────────────────────────────────────────────────

locals {
  name_prefix = "${var.project}-${var.environment}"

  common_tags = {
    Project     = var.project
    Environment = var.environment
    ManagedBy   = "terraform"
  }

  availability_zones = ["${var.region}a", "${var.region}b", "${var.region}c"]
}

# ─────────────────────────────────────────────────────────────────────────────
# Provider Configuration
# ─────────────────────────────────────────────────────────────────────────────

provider "aws" {
  region = var.region

  default_tags {
    tags = local.common_tags
  }
}

# ─────────────────────────────────────────────────────────────────────────────
# Data Sources
# ─────────────────────────────────────────────────────────────────────────────

data "aws_caller_identity" "current" {}
data "aws_availability_zones" "available" {
  state = "available"
}

# ─────────────────────────────────────────────────────────────────────────────
# Outputs
# ─────────────────────────────────────────────────────────────────────────────

output "region" {
  value = var.region
}

output "environment" {
  value = var.environment
}

output "name_prefix" {
  value = local.name_prefix
}
