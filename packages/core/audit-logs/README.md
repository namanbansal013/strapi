# Strapi Audit Logging System

A comprehensive audit logging solution for Strapi that automatically tracks all Content API operations (create, update, delete) with detailed change tracking, user context, and a REST API for querying audit logs.

## Table of Contents

- [Architectural Overview](#architectural-overview)
- [Implementation Details](#implementation-details)
- [Configuration](#configuration)
- [API Reference](#api-reference)
- [Security & Permissions](#security--permissions)
- [Performance Considerations](#performance-considerations)
- [Usage Examples](#usage-examples)
- [Troubleshooting](#troubleshooting)

## Architectural Overview

### System Integration

The audit logging system integrates with Strapi at multiple levels:

```mermaid
graph TB
    A[Content API Request] --> B[Entity Service]
    B --> C[Audit Decorator]
    C --> D[Original Entity Service]
    C --> E[Audit Logger Service]
    E --> F[Database]
    E --> G[Audit Log Collection]
    
    H[Admin Panel] --> I[Permission System]
    I --> J[Audit Log Controller]
    J --> K[REST API Endpoints]
    
    L[Server Config] --> M[Audit Configuration]
    M --> E
```

### Core Components

1. **Entity Service Decorator**: Intercepts CRUD operations from Content API
2. **Audit Logger Service**: Handles log creation, diff calculation, and querying
3. **Audit Log Content Type**: Database schema for storing audit entries
4. **REST API Controller**: Provides endpoints for querying audit logs
5. **Permission System**: Role-based access control for audit log access

### Data Flow

1. **Request Interception**: Content API requests are intercepted by the decorated entity service
2. **Operation Detection**: System identifies create, update, or delete operations
3. **Context Capture**: User information and request metadata are extracted
4. **Change Tracking**: For updates, field-level diffs are calculated
5. **Async Logging**: Audit entries are created asynchronously to avoid blocking requests
6. **Storage**: Logs are stored in the `content_api_audit_logs` collection

## Implementation Details

### 1. Core Module Structure

```
packages/core/audit-logs/
├── server/
│   └── src/
│       ├── index.ts                    # Module lifecycle hooks
│       ├── content-types/
│       │   └── audit-log/
│       │       ├── schema.json         # Database schema
│       │       └── index.ts           # Content type export
│       ├── services/
│       │   ├── audit-logger.ts        # Core logging service
│       │   ├── entity-service-decorator.ts  # Entity service extension
│       │   └── index.ts               # Service exports
│       ├── controllers/
│       │   ├── audit-log.ts           # REST API controller
│       │   └── index.ts               # Controller exports
│       └── routes/
│           └── index.ts               # Route definitions
├── package.json
├── tsconfig.json
└── README.md
```

### 2. Database Schema

The audit log content type stores comprehensive information about each operation:

```json
{
  "collectionName": "content_api_audit_logs",
  "info": {
    "singularName": "audit-log",
    "pluralName": "audit-logs",
    "displayName": "Audit Log",
    "description": "Stores audit trail of all content changes"
  },
  "attributes": {
    "contentType": {
      "type": "string",
      "required": true,
      "description": "UID of the content type (e.g., 'api::article.article')"
    },
    "action": {
      "type": "enumeration",
      "enum": ["create", "update", "delete"],
      "required": true,
      "description": "Type of operation performed"
    },
    "recordId": {
      "type": "string",
      "required": true,
      "description": "ID of the affected record"
    },
    "userId": {
      "type": "integer",
      "description": "ID of the user who performed the action"
    },
    "timestamp": {
      "type": "datetime",
      "required": true,
      "description": "When the action occurred"
    },
    "changedFields": {
      "type": "json",
      "description": "For updates: { fieldName: { before: value, after: value } }, For create/delete: full record data"
    },
    "metadata": {
      "type": "json",
      "description": "Request metadata (IP, user agent, request ID)"
    }
  },
  "indexes": [
    {
      "name": "audit_logs_content_type_index",
      "columns": ["content_type"],
      "type": null
    },
    {
      "name": "audit_logs_user_id_index",
      "columns": ["user_id"],
      "type": null
    },
    {
      "name": "audit_logs_timestamp_index",
      "columns": ["timestamp"],
      "type": null
    },
    {
      "name": "audit_logs_action_index",
      "columns": ["action"],
      "type": null
    },
    {
      "name": "audit_logs_record_id_index",
      "columns": ["record_id"],
      "type": null
    }
  ]
}
```

### 3. Entity Service Integration

The system decorates Strapi's entity service to intercept operations:

```typescript
// Entity Service Decorator
export function createAuditDecorator(strapi: Core.Strapi) {
  return (oldService: Modules.EntityService.EntityService) => {
    const auditLogger = (strapi as any).service('audit-logs::audit-logger');

    return {
      async create(uid: UID.ContentType, params: any) {
        const ctx = strapi.requestContext.get();
        const isContentAPI = ctx?.state?.route?.info?.type === 'content-api';

        if (!isContentAPI || !auditLogger.shouldAudit(uid)) {
          return oldService.create.call(this, uid, params);
        }

        const result = await oldService.create.call(this, uid, params);

        // Async logging to avoid blocking
        process.nextTick(() => {
          auditLogger.logCreate(uid, result.id, result, ctx?.state?.user);
        });

        return result;
      },
      // ... update and delete methods
    };
  };
}
```

### 4. Change Tracking Algorithm

The system calculates field-level diffs for update operations:

```typescript
calculateDiff(before: any, after: any) {
  const diff: Record<string, { before: any; after: any }> = {};
  const ignoredFields = ['updatedAt', 'updatedBy', 'publishedAt'];

  for (const key of Object.keys(after)) {
    if (ignoredFields.includes(key)) continue;

    const beforeValue = before[key];
    const afterValue = after[key];

    if (!_.isEqual(beforeValue, afterValue)) {
      diff[key] = { before: beforeValue, after: afterValue };
    }
  }
  return diff;
}
```

### 5. Permission System Integration

The system integrates with Strapi's users-permissions plugin for Content API access control:

```typescript
// Controller actions are marked as content-api
const createContentApiAction = (handler) => {
  const action = handler;
  action[Symbol.for('__type__')] = 'content-api';
  return action;
};

// Routes specify required scopes - both use the same permission
{
  method: 'GET',
  path: '/audit-logs',
  handler: 'audit-log.find',
  config: {
    auth: {
      strategies: ['users-permissions'],
      scope: ['audit-logs.read_audit_logs'],
    },
  },
}
```

A single permission `read_audit_logs` is automatically discovered by the users-permissions plugin and appears in the role settings UI. This permission controls access to both listing and viewing individual audit logs.

## Configuration

### Server Configuration

Add to your `config/server.js`:

```javascript
module.exports = ({ env }) => ({
  // ... other server config
  
  auditLog: {
    enabled: env.bool('AUDIT_LOG_ENABLED', true),
    // Optional: Override default exclusions
    excludeContentTypes: [
      'api::sensitive-data.sensitive-data',
      'api::internal.internal-log',
    ],
  },
});
```

### Environment Variables

```bash
# .env
AUDIT_LOG_ENABLED=true
```

### Default Exclusions

The system automatically excludes these content types:
- `plugin::upload.file`
- `plugin::upload.folder`
- `admin::permission`
- `admin::user`
- `admin::role`
- `admin::api-token`
- `admin::api-token-permission`
- `admin::transfer-token`
- `admin::transfer-token-permission`
- `plugin::users-permissions.permission`
- `plugin::users-permissions.role`
- `plugin::i18n.locale`
- `audit-logs::audit-log` (prevents recursive logging)

## API Reference

### Endpoints

#### GET /api/audit-logs

Retrieve audit logs with filtering and pagination.

**Query Parameters:**
- `contentType` (string): Filter by content type UID
- `userId` (number): Filter by user ID
- `action` (string): Filter by action type (create, update, delete)
- `dateFrom` (string): Filter by start date (ISO string)
- `dateTo` (string): Filter by end date (ISO string)
- `page` (number): Page number (default: 1)
- `pageSize` (number): Items per page (default: 25)

**Response:**
```json
{
  "data": [
    {
      "id": 1,
      "contentType": "api::article.article",
      "action": "update",
      "recordId": "123",
      "userId": 5,
      "timestamp": "2024-01-15T10:30:00.000Z",
      "changedFields": {
        "title": {
          "before": "Old Title",
          "after": "New Title"
        }
      },
      "metadata": {
        "ip": "192.168.1.1",
        "userAgent": "Mozilla/5.0...",
        "requestId": "req_123"
      }
    }
  ],
  "meta": {
    "total": 100,
    "page": 1,
    "pageSize": 25,
    "pageCount": 4
  }
}
```

#### GET /api/audit-logs/:id

Retrieve a specific audit log entry.

**Response:**
```json
{
  "data": {
    "id": 1,
    "contentType": "api::article.article",
    "action": "create",
    "recordId": "123",
    "userId": 5,
    "timestamp": "2024-01-15T10:30:00.000Z",
    "changedFields": {
      "title": "New Article",
      "content": "Article content..."
    },
    "metadata": {
      "ip": "192.168.1.1",
      "userAgent": "Mozilla/5.0...",
      "requestId": "req_123"
    }
  }
}
```

### Authentication

All endpoints require authentication via the users-permissions plugin:

```bash
curl -H "Authorization: Bearer YOUR_JWT_TOKEN" \
     "http://localhost:1337/api/audit-logs?contentType=api::article.article"
```

## Security & Permissions

### Role-Based Access Control

The audit logs system uses Strapi's users-permissions plugin for access control:

1. **Automatic Discovery**: The `read_audit_logs` permission is automatically discovered by users-permissions
2. **Scope-Based Authorization**: Both routes use the same scope (`audit-logs.read_audit_logs`)
3. **Strategy Verification**: The users-permissions strategy verifies permissions before allowing access
4. **Error Handling**: Returns 401 Unauthorized or 403 Forbidden for unauthorized access

### Permission Setup

1. Go to **Settings > Users & Permissions Plugin > Roles**
2. Select a role (e.g., "Authenticated", "Editor")
3. Scroll to **"Audit-logs"** section under Permissions
4. Enable the **"read_audit_logs"** permission
   - This grants access to both list audit logs and view individual audit log details
5. Save the role

**Note**: By default, no roles have access to audit logs. You must explicitly enable the `read_audit_logs` permission for each role that should have access.

### Security Considerations

- **Authentication Required**: All audit log endpoints require valid JWT tokens from users-permissions
- **Content API Only**: Only Content API operations are logged (admin panel excluded)
- **Request Metadata**: IP addresses and user agents are captured for security auditing
- **Recursive Prevention**: Audit logs themselves are excluded from logging
- **Explicit Permissions**: Access must be explicitly granted per role (secure by default)

## Performance Considerations

### Optimizations

1. **Asynchronous Logging**: Uses `process.nextTick()` to avoid blocking requests
2. **Database Indexes**: Optimized indexes on frequently queried fields
3. **Efficient Diff Calculation**: Only stores changed fields for updates
4. **Smart Exclusions**: Default exclusions prevent unnecessary logging

### Database Indexes

The system automatically creates indexes on frequently queried fields:
- `content_type` - For filtering by content type
- `user_id` - For filtering by user
- `timestamp` - For date range queries and sorting
- `action` - For filtering by operation type
- `record_id` - For tracking specific record changes

These indexes are defined in the schema and created automatically when Strapi initializes the database.

### Memory Usage

- **Minimal Impact**: Async logging prevents request blocking
- **Efficient Storage**: Only changed fields are stored for updates
- **Configurable Exclusions**: Reduces storage for unnecessary content types

## Usage Examples

### Basic Setup

1. **Enable in Configuration**:
```javascript
// config/server.js
module.exports = ({ env }) => ({
  auditLog: {
    enabled: true,
  },
});
```

2. **Set Permissions**:
   - Go to Admin Panel > Settings > Users & Permissions Plugin > Roles
   - Select a role (e.g., "Authenticated")
   - Find the "Audit-logs" section
   - Enable the "read_audit_logs" permission
   - Save the role

3. **Authenticate a User**:
```bash
# Login to get JWT token
curl -X POST http://localhost:1337/api/auth/local \
  -H "Content-Type: application/json" \
  -d '{
    "identifier": "user@example.com",
    "password": "password123"
  }'

# Response includes jwt token
{
  "jwt": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
  "user": { ... }
}
```

4. **Query Audit Logs**:
```bash
# Use the JWT token to access audit logs
curl -H "Authorization: Bearer YOUR_JWT_TOKEN" \
     "http://localhost:1337/api/audit-logs"
```

5. **Automatic Logging**:
   - All Content API operations are automatically logged
   - No additional code needed in your application

### Advanced Filtering

```bash
# Get all updates to articles by user 5 in the last week
curl -H "Authorization: Bearer TOKEN" \
     "http://localhost:1337/api/audit-logs?contentType=api::article.article&action=update&userId=5&dateFrom=2024-01-08T00:00:00.000Z"

# Get all deletions in the last day
curl -H "Authorization: Bearer TOKEN" \
     "http://localhost:1337/api/audit-logs?action=delete&dateFrom=2024-01-14T00:00:00.000Z"
```

### Custom Exclusions

```javascript
// config/server.js
module.exports = ({ env }) => ({
  auditLog: {
    enabled: true,
    excludeContentTypes: [
      'api::sensitive-data.sensitive-data',
      'api::internal.internal-log',
      'api::temp.temp-data',
    ],
  },
});
```

### Database Queries

Check if audit logs are being created:

```sql
-- Check recent audit logs
SELECT * FROM content_api_audit_logs 
ORDER BY timestamp DESC 
LIMIT 10;

-- Check by content type
SELECT * FROM content_api_audit_logs 
WHERE contentType = 'api::article.article' 
ORDER BY timestamp DESC;
```

### Log Analysis

Monitor server logs for audit-related messages:

```bash
# Watch for audit logging errors
tail -f logs/strapi.log | grep -i audit

# Check for permission errors
tail -f logs/strapi.log | grep -i "audit.*permission"
```

## Development

### Building the Module

```bash
# Build the audit-logs module
cd packages/core/audit-logs
npm run build

# Build entire Strapi project
yarn build
```

## License

This audit logging system is part of the Strapi core and follows the same license terms as Strapi.
