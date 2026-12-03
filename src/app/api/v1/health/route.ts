import { NextResponse } from 'next/server';
import { isSupabaseConfigured } from '@/lib/supabase/client';

/**
 * Clean REST API v1 Health & Architecture Status Endpoint
 * Designed for web diagnostics and future Android application connectivity.
 */
export async function GET() {
  return NextResponse.json({
    platform: 'Funun AI (فنون AI)',
    apiVersion: 'v1',
    phase: 'Phase 1 — Foundation',
    status: 'operational',
    database: {
      engine: 'Supabase PostgreSQL + pgvector',
      configured: isSupabaseConfigured(),
      tablesCount: 20,
      rlsEnabled: true,
    },
    aiProvidersSupported: ['gemini', 'openai', 'anthropic'],
    timestamp: new Date().toISOString(),
  });
}
