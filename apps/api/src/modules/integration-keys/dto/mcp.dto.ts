import { IsObject, IsOptional, IsString, MaxLength } from 'class-validator';

export interface McpToolDto {
  toolId: string;
  name: string;
  description: string;
  version: string;
  manifest: unknown;
}

export interface ListMcpToolsResponseDto {
  tools: McpToolDto[];
}

export class McpToolCallDto {
  @IsOptional()
  @IsString()
  @MaxLength(64)
  helperVersion?: string;

  @IsOptional()
  @IsObject()
  inputs?: Record<string, unknown>;
}

export interface McpToolCallResponseDto {
  runId: string;
  status: string;
  outputs: Record<string, unknown>;
  receiptId?: string | null;
}

