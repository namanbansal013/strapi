// Example configuration for audit logging in config/server.js
module.exports = ({ env }) => ({
  // ... other server config
  
  auditLog: {
    enabled: env.bool('AUDIT_LOG_ENABLED', true),
    // Optional: Override default exclusions
    // If not provided, sensible defaults are used automatically
    excludeContentTypes: [
      // Add your custom content types to exclude here
      'api::sensitive-data.sensitive-data',
      'api::internal.internal-log',
    ],
  },
});
