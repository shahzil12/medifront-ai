# MediFront AI — System Architecture

> Comprehensive reference mapping the **MediFront AI System Architecture** to the repository codebase, data flows, Supabase persistence layer, and current implementation status.

---

## 1. High-Level Architecture Overview

MediFront AI is built as a **Modular Monolith** (FastAPI backend + React/TypeScript SPA frontend) backed by **Supabase PostgreSQL**, designed around clean **Port & Adapter** boundaries so voice telephony, LLM providers, identity/SSO bridges, and vector retrieval can evolve without rewriting core domain logic.

```mermaid
flowchart LR
    subgraph Clients["1. Clients & Embed Hosts"]
        Web["Standalone Web Portals\n(Patient · Doctor · Admin)"]
        SDK["Embeddable SDKs\n(iframe / Web Component — Planned)"]
        Phone["Phone Callers\n(PSTN via Twilio SIP — Planned)"]
    end

    subgraph Gateway["2. API & Embed Gateway (FastAPI /api/v1)"]
        REST["REST Gateway\n(main.py + routers)"]
        SSO["SSO/OIDC Partner Auth Bridge\n(JWT RBAC — OIDC Planned)"]
        Hooks["Event Webhooks & API Versioning\n(/api/v1 — Webhooks Planned)"]
    end

    subgraph Core["3. Isolated Core Modules (Modular Monolith)"]
        Auth["service.auth\n(routers/auth.py · deps.py)"]
        Sched["service.scheduling\n(SlotLockManager · scheduling_service.py)"]
        EHR["service.ehr\n(routers/clinical.py)"]
        Admin["service.admin\n(routers/admin.py)"]
    end

    subgraph Runtime["4. AI & Post-Care Runtime"]
        Voice["VoiceReceptionistAgent\n(LiveKit Agents — Planned)"]
        RAG["Post-Care RAGEngine\n(services/rag_service.py)"]
        Triage["TriageRules\n(Emergency Keyword Escalation)"]
        Guard["GroundingValidator\n(Dosage/Diagnosis Refusal Gate)"]
    end

    subgraph Adapters["5. Port & Adapter Layer"]
        LLM["LLM / STT / TTS Adapters\n(adapters/llm_adapter.py)"]
        Tel["Twilio & LiveKit Telephony\n(Planned)"]
        Bus["Event Bus / Audit Adapter\n(adapters/audit_adapter.py)"]
        IdBridge["Identity/SSO Bridge\n(Planned)"]
    end

    subgraph Storage["6. Persistence & Storage (Supabase)"]
        PG["Supabase PostgreSQL 17 & pgvector\n(Advisory Locks · Dynamic Slots · Relational & Vector Data)"]
        Files["AES-256 Encrypted File Storage\n(Knowledge Docs · SHA-256 Tamper-Evident Audit Logs)"]
    end

    subgraph Embed["Embeddability Features"]
        Headless["Headless API-First Design"]
        Widgets["Drop-In UI Widgets"]
        TokenBridge["Token Exchange Bridge"]
        OutHooks["Outbound Webhooks / Event Bus"]
    end

    Web --> REST
    SDK -.-> SSO
    Phone -.-> Tel
    REST --> Auth & Sched & EHR & Admin
    REST --> RAG
    RAG --> Triage --> Guard --> LLM
    Voice -.-> RAG
    Core --> Bus --> Files
    Core --> PG
    RAG --> PG
    Gateway -.-> Headless & TokenBridge
    SDK -.-> Widgets
    Bus -.-> OutHooks
```

---

## 2. Layer-by-Layer Codebase Mapping

### 1. Clients & Embed Hosts (`frontend/`)
| Architecture Component | Current Implementation | File(s) |
| :--- | :--- | :--- |
| **Patient Portal** | Appointments, real-time slot booking, read-only EHR vitals/diagnoses/Rx, Grounded Post-Care AI chat, staff callback escalation | [PatientPortal.tsx](file:///D:/medifront-ai-main/medifront-ai-main/frontend/src/pages/PatientPortal.tsx) |
| **Doctor Command Center** | Today's queue KPIs, late-standby & overrun alerts, conflict resolution (`move`/`cancel`), verified EHR authoring, escalation resolution, RAG guideline approval | [DoctorCommandCenter.tsx](file:///D:/medifront-ai-main/medifront-ai-main/frontend/src/pages/DoctorCommandCenter.tsx) |
| **Admin Governance Dashboard** | Clinic KPIs, physician PMC verification & active toggles, operational thresholds (`ClinicSetting`), RAG knowledge base uploads, escalations, SHA-256 audit log viewer | [AdminDashboard.tsx](file:///D:/medifront-ai-main/medifront-ai-main/frontend/src/pages/AdminDashboard.tsx) |
| **Public Showcase & Auth** | Physician roster, specialty filter, sign-in & patient self-registration (`MRN-XXXX`) | [LoginPage.tsx](file:///D:/medifront-ai-main/medifront-ai-main/frontend/src/pages/LoginPage.tsx) |
| **API Client & Types** | Typed Axios client with JWT interceptor & session refresh | [client.ts](file:///D:/medifront-ai-main/medifront-ai-main/frontend/src/api/client.ts), [types/index.ts](file:///D:/medifront-ai-main/medifront-ai-main/frontend/src/types/index.ts), [App.tsx](file:///D:/medifront-ai-main/medifront-ai-main/frontend/src/App.tsx) |
| **Embeddable SDKs / Phone Callers** | *Planned* — `channel` field & nullable `Patient.user_id` + `potential_duplicate_flag` already modeled in DB | [models.py](file:///D:/medifront-ai-main/medifront-ai-main/backend/app/models.py#L37-L47) |

---

### 2. API & Embed Gateway (`backend/app/main.py`)
| Architecture Component | Current Implementation | File(s) |
| :--- | :--- | :--- |
| **REST Gateway & Versioning** | FastAPI app mounting `/api/v1/*` routers with CORS middleware | [main.py](file:///D:/medifront-ai-main/medifront-ai-main/backend/app/main.py) |
| **WebSocket Gateway** | *Planned* — needed for LiveKit / real-time voice or queue push updates | — |
| **SSO / OIDC Partner Auth Bridge** | Currently HS256 JWT + RBAC (`require_role`); OIDC/partner token exchange is *Planned* | [deps.py](file:///D:/medifront-ai-main/medifront-ai-main/backend/app/deps.py) |

---

### 3. Isolated Core Modules (`backend/app/routers/` & `backend/app/services/`)
| Module | Responsibilities | File(s) |
| :--- | :--- | :--- |
| **`service.auth`** | Login, patient self-registration (`MRN-XXXX` generation), `/me` profile hydration, `bcrypt` hashing, JWT issuance | [routers/auth.py](file:///D:/medifront-ai-main/medifront-ai-main/backend/app/routers/auth.py), [deps.py](file:///D:/medifront-ai-main/medifront-ai-main/backend/app/deps.py) |
| **`service.scheduling`** (`SlotLockManager`) | Verified doctor listing, dynamic slot computation (`WorkingHour` + `min_notice_minutes`), atomic booking with row-level lock (`SELECT ... FOR UPDATE`), 409 conflict prevention, patient cancellation, physician conflict resolution (`move`/`cancel` + guest callback escalation) | [routers/scheduling.py](file:///D:/medifront-ai-main/medifront-ai-main/backend/app/routers/scheduling.py), [services/scheduling_service.py](file:///D:/medifront-ai-main/medifront-ai-main/backend/app/services/scheduling_service.py) |
| **`service.ehr`** | Doctor daily queue & overrun delay calculation, late-standby detection (`late_grace_minutes`), appointment status transitions, verified EHR authoring (vitals, ICD-10, Rx, post-care instructions), automatic patient-scoped RAG indexing | [routers/clinical.py](file:///D:/medifront-ai-main/medifront-ai-main/backend/app/routers/clinical.py) |
| **`service.admin`** | Overview metrics, PMC license verification, user activation/deactivation (protecting last admin & flagging affected future appointments), clinic operational settings, escalation resolution, audit log inspection | [routers/admin.py](file:///D:/medifront-ai-main/medifront-ai-main/backend/app/routers/admin.py) |

---

### 4. AI & Voice Runtime (`services/rag_service.py` & `routers/rag.py`)
| Component | Current Implementation | File(s) |
| :--- | :--- | :--- |
| **`TriageRules`** | High-risk emergency keyword gate (`chest pain`, `shortness of breath`, `fainting`, etc.) that immediately logs an open `EscalationCase` and instructs ER care | [rag_service.py](file:///D:/medifront-ai-main/medifront-ai-main/backend/app/services/rag_service.py#L9-L36) |
| **`GroundingValidator`** | Dosage/prescription refusal gate (`double`, `increase dose`, `stop taking`, etc.), physician-approval gate (`is_approved == True` for `Doctor Care-Guideline`), and educational disclaimer | [rag_service.py](file:///D:/medifront-ai-main/medifront-ai-main/backend/app/services/rag_service.py#L8-L49), [routers/rag.py](file:///D:/medifront-ai-main/medifront-ai-main/backend/app/routers/rag.py#L40-L81) |
| **`Post-Care RAGEngine`** | Scoped retrieval over approved clinic `KnowledgeDoc`s + the current patient's `EHREntry` and patient-scoped post-care docs using TF-IDF cosine similarity (upgradeable to Supabase `pgvector`) | [rag_service.py](file:///D:/medifront-ai-main/medifront-ai-main/backend/app/services/rag_service.py#L50-L120) |
| **`VoiceReceptionistAgent`** | *Planned* (LiveKit Agents + Twilio SIP) | — |

---

### 5. Port & Adapter Layer (`backend/app/adapters/`)
| Adapter | Current Implementation | File(s) |
| :--- | :--- | :--- |
| **LLM Adapter** | Calls local Ollama (`http://localhost:11434/api/generate`) with deterministic grounded fallback when offline; swappable to OpenAI / Gemini / vLLM | [llm_adapter.py](file:///D:/medifront-ai-main/medifront-ai-main/backend/app/adapters/llm_adapter.py) |
| **Audit / Event Adapter** | Post-commit FastAPI `BackgroundTasks` writer with SHA-256 hash chaining (`prev_hash` + payload -> `entry_hash`) | [audit_adapter.py](file:///D:/medifront-ai-main/medifront-ai-main/backend/app/adapters/audit_adapter.py) |
| **STT / TTS / Telephony / Event Bus / SSO Bridge** | *Planned* | — |

---

### 6. Persistence & Storage (`backend/app/database.py` & `models.py`)
Connected to **Supabase PostgreSQL 17** via `postgresql+psycopg://` (Session Pooler, SSL required).

- **Diagram Target vs. Current Reality:**
  - **PostgreSQL & `pgvector` (`Advisory Locks`, `Dynamic Slots`, relational & vector data):** Relational tables + dynamic slot generation + row-level locks (`SELECT ... FOR UPDATE`) are live in Supabase; `pg_advisory_lock` and `pgvector` embeddings are *Planned* (RAG currently uses TF-IDF).
  - **AES-256 Encrypted File Storage (`Knowledge Docs`, SHA-256 tamper-evident audit logs):** `knowledge_docs` and SHA-256 hash-chained `audit_logs` (`prev_hash` / `entry_hash`) are live in PostgreSQL; encrypted external blob/file storage (e.g., Supabase Storage / KMS AES-256) is *Planned*.

### 7. Embeddability Features (Right Sidebar in Diagram)
| Diagram Feature | Current Status | Notes |
| :--- | :--- | :--- |
| **Headless API-First Design** | **Implemented** | All portals consume `/api/v1/*` JSON REST endpoints ([main.py](file:///D:/medifront-ai-main/medifront-ai-main/backend/app/main.py)). |
| **Drop-In UI Widgets** | *Planned* | Standalone React portals exist; iframe / Web Component bundle not yet built. |
| **Token Exchange Bridge** | *Planned* | Standard JWT RBAC exists in [deps.py](file:///D:/medifront-ai-main/medifront-ai-main/backend/app/deps.py); OIDC/partner token exchange is planned. |
| **Outbound Webhooks / Event Bus** | *Planned* | Internal `BackgroundTasks` audit writer exists in [audit_adapter.py](file:///D:/medifront-ai-main/medifront-ai-main/backend/app/adapters/audit_adapter.py); external webhook dispatch is planned. |

| Table | Purpose | Key Relationships |
| :--- | :--- | :--- |
| `users` | Auth accounts & roles (`admin`, `doctor`, `staff`, `patient`) | 1:1 -> `doctors`, `patients` |
| `doctors` | Specialty, `pmc_license`, `is_verified` | 1:N -> `working_hours`, `appointments` |
| `patients` | `mrn`, `full_name`, `blood_group`, `allergies`, `potential_duplicate_flag` (nullable `user_id` for phone guests) | 1:N -> `appointments`, `ehr_entries` |
| `working_hours` | Per-doctor weekday schedule (`0`–`6`, `start_time`, `end_time`, `slot_minutes`) | N:1 -> `doctors` |
| `appointments` | `slot_start`, `slot_end`, `channel`, `reason`, `status`, `notice_message` | N:1 -> `doctors`, `patients` |
| `ehr_entries` | Vitals, `icd_code`, `diagnosis_description`, prescription, `instructions` | N:1 -> `patients`, `doctors`, `appointments` |
| `knowledge_docs` | Clinic FAQs, Doctor Care-Guidelines (`is_approved`), and patient-scoped post-care docs | Optional N:1 -> `patients` |
| `escalation_cases` | Emergency symptom alerts, staff callbacks, guest reschedule callbacks | Standalone ticket queue |
| `clinic_settings` | `clinic_name`, `min_notice_minutes`, `late_grace_minutes`, `cosine_threshold` | Singleton config row |
| `audit_logs` | Tamper-evident logs with `prev_hash` and `entry_hash` (SHA-256 chain) | Append-only |

---

## 3. Environment & Runtime Notes

- **Backend environment (`backend/.env`):** Uses `DATABASE_URL` (Supabase Session Pooler with `?sslmode=require`), `SECRET_KEY`, `ALGORITHM`, `ACCESS_TOKEN_EXPIRE_MINUTES`.
- **SQLAlchemy pure-Python mode:** On Windows hosts with Application Control blocking unsigned `.pyd` extensions in `backend/venv`, removing `*_cy*.pyd` from `backend/venv/Lib/site-packages/sqlalchemy/` allows SQLAlchemy 2.1 to run cleanly using its built-in pure-Python modules.
- **Seeded Demo Accounts (from [seed.py](file:///D:/medifront-ai-main/medifront-ai-main/backend/seed.py)):**
  - **Admin:** `admin@medifront.ai` / `admin123`
  - **Doctor:** `dr.sara@medifront.ai` / `doctor123` (Dr. Sara Ahmed, `PMC-88421-P`)
  - **Patient:** `usman@patient.com` / `patient123` (Usman Tariq, `MRN-1001`)

---

## 4. How to Change / Customize Data

1. **Via the Portals (No SQL needed):**
   - **Clinic Settings & RAG Docs:** Sign in as **Admin** -> *Clinic Settings* / *Knowledge Base*.
   - **Approve Guidelines & Author EHR:** Sign in as **Doctor** -> *Escalations & Guidelines* / *Verified EHR Editor*.
   - **New Patients:** Use *Register Patient* on the sign-in page (auto-generates `MRN-XXXX`).
2. **Via `backend/seed.py` (for clean initial clinic data):**
   - Edit [seed.py](file:///D:/medifront-ai-main/medifront-ai-main/backend/seed.py) to replace the default admin, doctors, working hours, patients, or RAG protocols.
   - Note: `seed.py` skips seeding if `users` already has rows—so clear/reset the Supabase tables first if re-seeding from scratch.
3. **Directly in Supabase:**
   - Open your Supabase project -> **Table Editor** (or **SQL Editor**) to insert/update rows in `users`, `doctors`, `working_hours`, `patients`, `clinic_settings`, or `knowledge_docs`.
