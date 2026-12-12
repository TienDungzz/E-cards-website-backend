# Sơ đồ identity

Nguồn: [schema.json](../schema.json). File tự sinh; sửa nguồn rồi chạy `npm run docs:generate`.

[Mở ảnh PNG](identity.png). Sơ đồ chỉ hiển thị cột chính; constraint đầy đủ xem [database](../database.md) và [tính toàn vẹn](../data-integrity.md). Mô hình đầy đủ dự kiến; runtime theo SQL migrations và [kế hoạch](../implementation-plan.md).

```mermaid
erDiagram
    users {
        uuid id PK
        text role
        uuid free_template_id FK
        text email UK
        text password_hash
        text display_name
        text status
        timestamptz email_verified_at
        timestamptz created_at
    }
    sessions {
        uuid id PK
        uuid user_id FK
        timestamptz expires_at
        timestamptz revoked_at
        timestamptz created_at
        timestamptz password_verified_at
        timestamptz mfa_verified_at
        text user_agent_label
        text auth_role
    }
    refresh_tokens {
        uuid id PK
        uuid session_id FK
        uuid parent_token_id UK, FK
        text token_hash UK
        timestamptz expires_at
        timestamptz used_at
        timestamptz revoked_at
        timestamptz created_at
    }
    auth_tokens {
        uuid id PK
        uuid user_id FK
        text purpose
        text token_hash UK
        timestamptz expires_at
        timestamptz used_at
        timestamptz created_at
    }
    audit_logs {
        uuid id PK
        uuid actor_user_id FK
        text action
        text target_type
        text target_id
        jsonb safe_metadata
        timestamptz created_at
    }
    card_templates {
        uuid id PK
        text code UK
        text name
        smallint occasion_id FK
        smallint style_id FK
        jsonb default_content
        boolean is_active
        timestamptz created_at
        timestamptz updated_at
    }
    webauthn_credentials {
        uuid id PK
        uuid user_id FK
        text credential_id UK
        bytea public_key
        bigint sign_count
        text label
        jsonb transports
        boolean backed_up
        timestamptz created_at
    }
    mfa_challenges {
        uuid id PK
        uuid user_id FK
        uuid session_id FK
        text purpose
        text challenge UK
        text capability_hash UK
        integer attempts
        timestamptz expires_at
        timestamptz consumed_at
    }
    mfa_recovery_codes {
        uuid id PK
        uuid user_id FK
        text code_hash UK
        timestamptz created_at
        timestamptz used_at
        timestamptz revoked_at
    }
    reauth_grants {
        uuid id PK
        uuid user_id FK
        uuid session_id FK
        bigint identity_version
        text action
        text resource_id
        text payload_hash
        text binding_key_id
        uuid source_challenge_id UK, FK
    }
    email_delivery_intents {
        uuid id PK
        uuid user_id FK
        uuid auth_token_id UK, FK
        text purpose
        timestamptz expires_at
        text payload_ciphertext
        text status
        uuid attempt_id
        text provider_message_id
    }
    mfa_setup_requests {
        uuid id PK
        uuid user_id FK
        text purpose
        text auth_role
        bigint identity_version
        integer attempts
        timestamptz expires_at
        timestamptz used_at
        timestamptz revoked_at
    }
    mfa_support_challenges {
        uuid id PK
        uuid actor_user_id FK
        uuid session_id FK
        uuid target_user_id FK
        bigint actor_version
        bigint target_version
        text payload_hash
        text challenge UK
        text token_hash UK
    }
    reauth_challenges {
        uuid id PK
        uuid user_id FK
        uuid session_id FK
        bigint identity_version
        text action
        text resource_id
        text payload_hash
        text binding_key_id
        text method
    }
    card_templates o|--o{ users : free_template_id
    users ||--o{ sessions : user_id
    webauthn_credentials o|--o{ sessions : mfa_credential_id
    sessions ||--o{ refresh_tokens : session_id
    refresh_tokens o|--o| refresh_tokens : parent_token_id
    users ||--o{ auth_tokens : user_id
    users o|--o{ audit_logs : actor_user_id
    users ||--o{ webauthn_credentials : user_id
    users ||--o{ mfa_challenges : user_id
    sessions o|--o{ mfa_challenges : session_id
    mfa_setup_requests o|--o{ mfa_challenges : setup_request_id
    reauth_grants o|--o{ mfa_challenges : reauth_grant_id
    users ||--o{ mfa_recovery_codes : user_id
    users ||--o{ reauth_grants : user_id
    sessions ||--o{ reauth_grants : session_id
    reauth_challenges ||--o| reauth_grants : source_challenge_id
    webauthn_credentials o|--o{ reauth_grants : credential_id
    users ||--o{ email_delivery_intents : user_id
    auth_tokens o|--o| email_delivery_intents : auth_token_id
    users ||--o{ mfa_setup_requests : user_id
    users o|--o{ mfa_setup_requests : actor_user_id
    users ||--o{ mfa_support_challenges : actor_user_id
    sessions ||--o{ mfa_support_challenges : session_id
    users ||--o{ mfa_support_challenges : target_user_id
    users ||--o{ reauth_challenges : user_id
    sessions ||--o{ reauth_challenges : session_id
```

PK: khóa chính; UK: khóa duy nhất; FK: khóa ngoại. Khóa ghép/partial index và số dòng tối thiểu cần đọc cùng quy tắc nghiệp vụ. [Tất cả sơ đồ](README.md).
