import type { Core } from '@strapi/types';

interface AuditLogConfig {
  enabled?: boolean;
  excludeContentTypes?: string[];
}

export default ({ strapi }: { strapi: Core.Strapi }) => ({
  shouldAudit(contentType: string) {
    const config = strapi.config.get<AuditLogConfig>('auditLog', { enabled: true });
    if (!config.enabled) return false;
    
    // Default exclusions for system content types
    const defaultExclusions = [
      'plugin::upload.file',
      'plugin::upload.folder',
      'admin::permission',
      'admin::user',
      'admin::role',
      'admin::api-token',
      'admin::api-token-permission',
      'admin::transfer-token',
      'admin::transfer-token-permission',
      'plugin::users-permissions.permission',
      'plugin::users-permissions.role',
      'plugin::i18n.locale',
      'audit-logs::audit-log', // Prevent recursive logging
    ];
    
    // Merge user exclusions with defaults
    const excludedTypes = [...defaultExclusions, ...(config.excludeContentTypes || [])];
    return !excludedTypes.includes(contentType);
  },
  
  calculateDiff(before: any, after: any) {
    const diff: Record<string, { before: any; after: any }> = {};
    const ignoredFields = ['updatedAt', 'updatedBy', 'publishedAt'];
    
    // Check all fields in the after object
    for (const key in after) {
      if (ignoredFields.includes(key)) continue;
      
      const beforeVal = before?.[key];
      const afterVal = after[key];
      
      // Compare values - handle null, undefined, and complex objects
      if (JSON.stringify(beforeVal) !== JSON.stringify(afterVal)) {
        diff[key] = { before: beforeVal, after: afterVal };
      }
    }
    
    // Check for deleted fields
    if (before) {
      for (const key in before) {
        if (ignoredFields.includes(key)) continue;
        if (!(key in after)) {
          diff[key] = { before: before[key], after: undefined };
        }
      }
    }
    
    return diff;
  },
  
  async log(action: 'create' | 'update' | 'delete', contentType: string, recordId: string | number, data: any, user: any) {
    const ctx = strapi.requestContext.get();
    
    try {
      await strapi.db.query('audit-logs::audit-log').create({
        data: {
          contentType,
          action,
          recordId: String(recordId),
          userId: user?.id,
          timestamp: new Date(),
          changedFields: data,
          metadata: {
            ip: ctx?.request?.ip,
            userAgent: ctx?.request?.headers?.['user-agent'],
            requestId: ctx?.state?.requestId,
          },
        },
      });
    } catch (error) {
      strapi.log.error(`Failed to create ${action} audit log:`, error);
    }
  },
  
  // Convenience methods for better readability
  async logCreate(contentType: string, recordId: string | number, data: any, user: any) {
    return this.log('create', contentType, recordId, data, user);
  },
  
  async logUpdate(contentType: string, recordId: string | number, diff: any, user: any) {
    return this.log('update', contentType, recordId, diff, user);
  },
  
  async logDelete(contentType: string, recordId: string | number, data: any, user: any) {
    return this.log('delete', contentType, recordId, data, user);
  },
  
  async find(filters: any = {}, pagination: any = {}) {
    const query = strapi.db.query('audit-logs::audit-log');
    
    const where: any = {};
    if (filters.contentType) where.contentType = filters.contentType;
    if (filters.userId) where.userId = filters.userId;
    if (filters.action) where.action = filters.action;
    if (filters.dateFrom || filters.dateTo) {
      where.timestamp = {};
      if (filters.dateFrom) where.timestamp.$gte = new Date(filters.dateFrom);
      if (filters.dateTo) where.timestamp.$lte = new Date(filters.dateTo);
    }
    
    const pageSize = pagination.pageSize || 25;
    const page = pagination.page || 1;
    
    const [results, total] = await Promise.all([
      query.findMany({
        where,
        limit: pageSize,
        offset: (page - 1) * pageSize,
        orderBy: { timestamp: 'desc' },
      }),
      query.count({ where }),
    ]);
    
    return {
      data: results,
      meta: {
        total,
        page,
        pageSize,
        pageCount: Math.ceil(total / pageSize),
      },
    };
  },
});
