import asyncio
from datetime import datetime
from typing import Any, Callable
from fastapi import WebSocket


class AlertManager:
    """Real-time notification manager for WebSocket dashboard clients and synchronous hooks."""

    def __init__(self) -> None:
        self._connections: list[tuple[WebSocket, str, int | None]] = []
        self._hooks: list[Callable[[dict[str, Any]], None]] = []
        self._recent_alerts: list[dict[str, Any]] = []
        self._loop: asyncio.AbstractEventLoop | None = None

    def set_event_loop(self, loop: asyncio.AbstractEventLoop) -> None:
        self._loop = loop

    def register_hook(self, hook: Callable[[dict[str, Any]], None]) -> None:
        if hook not in self._hooks:
            self._hooks.append(hook)

    def unregister_hook(self, hook: Callable[[dict[str, Any]], None]) -> None:
        if hook in self._hooks:
            self._hooks.remove(hook)

    async def connect(self, websocket: WebSocket, role: str, doctor_id: int | None = None) -> None:
        await websocket.accept()
        self._loop = asyncio.get_running_loop()
        self._connections.append((websocket, role, doctor_id))

    def disconnect(self, websocket: WebSocket) -> None:
        self._connections = [item for item in self._connections if item[0] is not websocket]

    def get_recent_alerts(self, role: str, doctor_id: int | None = None, limit: int = 20) -> list[dict[str, Any]]:
        results = []
        for alert in reversed(self._recent_alerts):
            if role in {"admin", "staff"}:
                results.append(alert)
            elif role == "doctor" and (alert.get("doctor_id") is None or alert.get("doctor_id") == doctor_id):
                results.append(alert)
            if len(results) >= limit:
                break
        return results

    async def _broadcast_ws(self, event: dict[str, Any]) -> None:
        stale: list[WebSocket] = []
        target_doctor_id = event.get("doctor_id")
        for ws, role, doc_id in list(self._connections):
            should_send = role in {"admin", "staff"} or (
                role == "doctor" and (target_doctor_id is None or doc_id == target_doctor_id)
            )
            if not should_send:
                continue
            try:
                await ws.send_json(event)
            except Exception:
                stale.append(ws)
        for ws in stale:
            self.disconnect(ws)

    def emit_escalation_alert(
        self,
        escalation_id: int,
        risk_level: str,
        trigger_type: str,
        patient_email: str,
        mrn: str | None,
        summary: str,
        doctor_id: int | None = None,
        chat_session_id: int | None = None,
    ) -> dict[str, Any]:
        event = {
            "type": "ESCALATION_ALERT",
            "escalation_id": escalation_id,
            "risk_level": risk_level,
            "trigger_type": trigger_type,
            "patient_email": patient_email,
            "mrn": mrn,
            "doctor_id": doctor_id,
            "chat_session_id": chat_session_id,
            "summary": summary,
            "created_at": datetime.utcnow().isoformat(),
        }
        self._recent_alerts.append(event)
        if len(self._recent_alerts) > 100:
            self._recent_alerts = self._recent_alerts[-100:]

        for hook in list(self._hooks):
            try:
                hook(event)
            except Exception:
                pass

        if self._connections and self._loop and self._loop.is_running():
            try:
                asyncio.run_coroutine_threadsafe(self._broadcast_ws(event), self._loop)
            except Exception:
                pass

        return event


alert_manager = AlertManager()
