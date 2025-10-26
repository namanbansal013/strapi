import type { Context } from 'koa';

// Mark the read_audit_logs action as content-api so it appears in users-permissions UI
const read_audit_logs = async (ctx: Context) => {
  // This is a placeholder action that represents the permission
  // Both find and findOne routes use this permission via scope
};
(read_audit_logs as any)[Symbol.for('__type__')] = 'content-api';

export default {
  // Export the permission action for users-permissions discovery
  read_audit_logs,
  
  // Route handlers
  async find(ctx: Context) {
    const { query } = ctx.request;
    
    const filters = {
      contentType: query.contentType as string,
      userId: query.userId ? Number(query.userId) : undefined,
      action: query.action as string,
      dateFrom: query.dateFrom as string,
      dateTo: query.dateTo as string,
    };
    
    const pagination = {
      page: query.page ? Number(query.page) : 1,
      pageSize: query.pageSize ? Number(query.pageSize) : 25,
    };
    
    const results = await (strapi as any).service('audit-logs::audit-logger').find(filters, pagination);
    
    ctx.body = results;
  },
  
  async findOne(ctx: Context) {
    const { id } = ctx.params;
    
    const auditLog = await strapi.db.query('audit-logs::audit-log').findOne({
      where: { id },
    });
    
    if (!auditLog) {
      return ctx.notFound('Audit log not found');
    }
    
    ctx.body = { data: auditLog };
  },
};
