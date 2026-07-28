/**
 * Office Diagnostics Module
 * 
 * Instruments the movement pipeline for debugging frozen agents.
 * 
 * DEBUG MODE ONLY - Disabled in production builds.
 * 
 * Access via: GET /api/debug/movement
 */

import { useOfficeStore } from "./office-store";

interface MovementDiagnostics {
  timestamp: number;
  connection: {
    gatewayConnected: boolean;
    lastWsEvent: number | null;
    wsEventCount: number;
  };
  movement: {
    activeAgents: string[];
    queueSize: number;
  };
  animation: {
    rafRunning: boolean;
    lastFrameTime: number;
    frameCount: number;
    lastTickTime: number;
  };
  agents: Record<string, AgentDiagnostics>;
}

interface AgentDiagnostics {
  id: string;
  name: string;
  status: string;
  zone: string;
  position: { x: number; y: number };
  movement: {
    active: boolean;
    progress: number;
    fromZone: string | null;
    toZone: string | null;
    pathLength: number;
    currentPathIndex: number;
    elapsedMs: number;
    estimatedRemainingMs: number;
  } | null;
  timestamps: {
    lastActiveAt: number;
    lastMovementTick: number;
    arrivedAtHotDeskAt: number | null;
    arrivedAtMeetingAt: number | null;
  };
  diagnosis: {
    isStuck: boolean;
    reason: string;
    recommendation: string;
  };
}

// Internal state for diagnostics
let frameCount = 0;
let lastFrameTime = 0;
let rafRunning = false;
let wsEventCount = 0;
let lastWsEvent: number | null = null;
let lastMovementTick = 0;

// Track RAF state
export function markFrameStart(): void {
  frameCount++;
  lastFrameTime = Date.now();
  rafRunning = true;
}

export function markFrameEnd(): void {
  rafRunning = false;
}

export function markMovementTick(): void {
  lastMovementTick = Date.now();
}

export function markWsEvent(): void {
  wsEventCount++;
  lastWsEvent = Date.now();
}

// Main diagnostics collector
export function collectMovementDiagnostics(): MovementDiagnostics {
  const store = useOfficeStore.getState();
  const now = Date.now();

  const agentDiagnostics: Record<string, AgentDiagnostics> = {};

  for (const [agentId, agent] of store.agents) {
    const movement = agent.movement;
    
    // Calculate diagnosis
    let isStuck = false;
    let reason = "working";
    let recommendation = "Agent moving normally";

    if (!movement) {
      // No movement - check if should be moving
      if (agent.status === "moving" || agent.status === "walking") {
        isStuck = true;
        reason = "status_says_moving_but_no_movement";
        recommendation = "Check if movement was cancelled";
      } else {
        reason = "idle";
        recommendation = "No action needed";
      }
    } else {
      // Has movement - check for stalls
      if (movement.progress > 0 && movement.progress < 1) {
        const timeSinceTick = now - lastMovementTick;
        if (timeSinceTick > 1000) {
          isStuck = true;
          reason = "movement_tick_stalled";
          recommendation = "tickMovement() not called - RAF may be paused";
        }
        
        const expectedProgress = (now - movement.startTime) / movement.duration;
        if (movement.progress < expectedProgress - 0.1) {
          isStuck = true;
          reason = "progress_stalled";
          recommendation = "Interpolation not advancing";
        }
      }
    }

    // Check for stale WebSocket
    if (lastWsEvent && now - lastWsEvent > 30000) {
      if (!isStuck) {
        isStuck = true;
        reason = "ws_disconnected";
        recommendation = "No recent WebSocket events";
      }
    }

    agentDiagnostics[agentId] = {
      id: agent.id,
      name: agent.name,
      status: agent.status,
      zone: agent.zone,
      position: { ...agent.position },
      movement: movement ? {
        active: true,
        progress: movement.progress,
        fromZone: movement.fromZone,
        toZone: movement.toZone,
        pathLength: movement.path.length,
        currentPathIndex: Math.floor(movement.progress * movement.path.length),
        elapsedMs: now - movement.startTime,
        estimatedRemainingMs: Math.max(0, movement.duration - (now - movement.startTime)),
      } : null,
      timestamps: {
        lastActiveAt: agent.lastActiveAt,
        lastMovementTick,
        arrivedAtHotDeskAt: agent.arrivedAtHotDeskAt,
        arrivedAtMeetingAt: agent.arrivedAtMeetingAt,
      },
      diagnosis: {
        isStuck,
        reason,
        recommendation,
      },
    };
  }

  // Count active moving agents
  const activeAgents = Object.values(agentDiagnostics)
    .filter(a => a.movement?.active && a.movement.progress < 1)
    .map(a => a.id);

  return {
    timestamp: now,
    connection: {
      gatewayConnected: store.connectionState === "connected",
      lastWsEvent,
      wsEventCount,
    },
    movement: {
      activeAgents,
      queueSize: activeAgents.length,
    },
    animation: {
      rafRunning,
      lastFrameTime,
      frameCount,
      lastTickTime: lastMovementTick,
    },
    agents: agentDiagnostics,
  };
}

// Reset diagnostics (for testing)
export function resetDiagnostics(): void {
  frameCount = 0;
  lastFrameTime = 0;
  rafRunning = false;
  wsEventCount = 0;
  lastWsEvent = null;
  lastMovementTick = 0;
}