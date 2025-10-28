import type { Core, Modules, UID } from '@strapi/types';

export function createAuditDecorator(strapi: Core.Strapi) {
  return (oldService: Modules.EntityService.EntityService) => {
    const auditLogger = (strapi as any).service('audit-logs::audit-logger');
    
    // Helper to check if we should audit this request
    const shouldAuditRequest = (uid: UID.ContentType) => {
      const ctx = strapi.requestContext.get();
      const isContentAPI = ctx?.state?.route?.info?.type === 'content-api';
      return isContentAPI && auditLogger.shouldAudit(uid);
    };
    
    return {
      async create(uid: UID.ContentType, params: any) {
        if (!shouldAuditRequest(uid)) {
          return oldService.create.call(this, uid, params);
        }
        
        const result = await oldService.create.call(this, uid, params);
        const ctx = strapi.requestContext.get();
        
        process.nextTick(() => {
          auditLogger.logCreate(uid, result.id, result, ctx?.state?.user);
        });
        
        return result;
      },
      
      async update(uid: UID.ContentType, entityId: string | number, params: any) {
        if (!shouldAuditRequest(uid)) {
          return oldService.update.call(this, uid, entityId, params);
        }
        
        const before = await oldService.findOne.call(this, uid, entityId);
        const result = await oldService.update.call(this, uid, entityId, params);
        const ctx = strapi.requestContext.get();
        
        // Only log if both before and result exist (entity was found and updated)
        if (before && result) {
          process.nextTick(() => {
            const diff = auditLogger.calculateDiff(before, result);
            if (Object.keys(diff).length > 0) {
              auditLogger.logUpdate(uid, entityId, diff, ctx?.state?.user);
            }
          });
        }
        
        return result;
      },
      
      async delete(uid: UID.ContentType, entityId: string | number, params?: any) {
        if (!shouldAuditRequest(uid)) {
          return oldService.delete.call(this, uid, entityId, params);
        }
        
        const before = await oldService.findOne.call(this, uid, entityId);
        const result = await oldService.delete.call(this, uid, entityId, params);
        const ctx = strapi.requestContext.get();
        
        // Only log if entity existed before deletion
        if (before) {
          process.nextTick(() => {
            auditLogger.logDelete(uid, entityId, before, ctx?.state?.user);
          });
        }
        
        return result;
      },
    };
  };
}
