import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  ArgAsset,
  ArgNode,
  CannedResponseTemplate,
  MiniGameChallenge,
  PushNotificationItem,
  SocialDispatch,
  TeamMemberPresence,
  TimelineEvent,
} from '../types/arg';

export interface RoomSyncState {
  templateId: string;
  nodes: ArgNode[];
  timeline: TimelineEvent[];
  social: SocialDispatch[];
  notifications: PushNotificationItem[];
  minigames: MiniGameChallenge[];
  assets: ArgAsset[];
  cannedResponses: CannedResponseTemplate[];
}

interface UseArgSyncOptions {
  roomId: string;
  operatorName: string;
  activeTab: string;
  initialSeed: RoomSyncState;
  onRemoteState: (state: RoomSyncState) => void;
  onRemoteTemplate: (templateId: string, nodes: ArgNode[]) => void;
  onNodeUpsert: (node: ArgNode) => void;
  onNodeDelete: (id: string) => void;
  onTimelineUpsert: (item: TimelineEvent) => void;
  onSocialPost: (post: SocialDispatch) => void;
  onAssetUpsert: (asset: ArgAsset) => void;
  onMinigameUpsert: (game: MiniGameChallenge) => void;
  onCannedUpsert: (tmpl: CannedResponseTemplate) => void;
  onPushNotification: (notif: PushNotificationItem) => void;
}

export function useArgSync(options: UseArgSyncOptions) {
  const [connected, setConnected] = useState(false);
  const [clientId, setClientId] = useState<string | null>(null);
  const [presence, setPresence] = useState<TeamMemberPresence[]>([]);
  const wsRef = useRef<WebSocket | null>(null);
  const queueRef = useRef<string[]>([]);
  const optionsRef = useRef(options);
  optionsRef.current = options;

  const sendMessage = useCallback((type: string, payload?: unknown) => {
    const raw = JSON.stringify({
      type,
      roomId: optionsRef.current.roomId,
      payload,
    });
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(raw);
    } else {
      queueRef.current.push(raw);
    }
  }, []);

  useEffect(() => {
    let closed = false;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

    const connect = () => {
      if (closed) return;
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${protocol}//${window.location.host}/ws`);
      wsRef.current = ws;

      ws.onopen = () => {
        setConnected(true);
        ws.send(
          JSON.stringify({
            type: 'room:join',
            roomId: optionsRef.current.roomId,
            payload: {
              name: optionsRef.current.operatorName,
              role: 'Puppetmaster',
            },
          })
        );
        while (queueRef.current.length > 0) {
          const item = queueRef.current.shift();
          if (item) ws.send(item);
        }
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);
          switch (msg.type) {
            case 'room:init': {
              setClientId(msg.clientId || null);
              if (Array.isArray(msg.presence)) setPresence(msg.presence);
              if (msg.state && Array.isArray(msg.state.nodes) && msg.state.nodes.length === 0) {
                // Seed empty room with starter blueprint
                ws.send(
                  JSON.stringify({
                    type: 'room:seed',
                    roomId: optionsRef.current.roomId,
                    payload: optionsRef.current.initialSeed,
                  })
                );
              } else if (msg.state) {
                optionsRef.current.onRemoteState(msg.state);
              }
              break;
            }
            case 'presence:sync':
              if (Array.isArray(msg.presence)) setPresence(msg.presence);
              break;
            case 'template:loaded':
              optionsRef.current.onRemoteTemplate(msg.templateId, msg.nodes || []);
              break;
            case 'node:upsert':
              if (msg.payload) optionsRef.current.onNodeUpsert(msg.payload);
              break;
            case 'node:delete':
              if (msg.payload?.id) optionsRef.current.onNodeDelete(msg.payload.id);
              break;
            case 'timeline:upsert':
              if (msg.payload) optionsRef.current.onTimelineUpsert(msg.payload);
              break;
            case 'social:post':
              if (msg.payload) optionsRef.current.onSocialPost(msg.payload);
              break;
            case 'asset:upsert':
              if (msg.payload) optionsRef.current.onAssetUpsert(msg.payload);
              break;
            case 'minigame:upsert':
              if (msg.payload) optionsRef.current.onMinigameUpsert(msg.payload);
              break;
            case 'canned:upsert':
              if (msg.payload) optionsRef.current.onCannedUpsert(msg.payload);
              break;
            case 'notification:push':
              if (msg.payload) optionsRef.current.onPushNotification(msg.payload);
              break;
          }
        } catch {
          // Ignore malformed frame
        }
      };

      ws.onclose = () => {
        setConnected(false);
        if (!closed) {
          reconnectTimer = setTimeout(connect, 2000);
        }
      };
    };

    connect();

    return () => {
      closed = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      wsRef.current?.close();
    };
  }, [options.roomId]);

  useEffect(() => {
    if (connected) {
      sendMessage('presence:update', {
        name: options.operatorName,
        activeTab: options.activeTab,
      });
    }
  }, [connected, options.operatorName, options.activeTab, sendMessage]);

  return {
    connected,
    clientId,
    presence,
    sendMessage,
  };
}
