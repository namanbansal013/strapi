export default {
  type: 'content-api',
  routes: [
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
    },
    {
      method: 'GET',
      path: '/audit-logs/:id',
      handler: 'audit-log.findOne',
      config: {
        auth: {
          strategies: ['users-permissions'],
          scope: ['audit-logs.read_audit_logs'],
        },
      },
    },
  ],
};
