import type { Core } from '@strapi/types';
import { defineProvider } from './provider';

export default defineProvider({
  async register(strapi: Core.Strapi) {
    try {
      // Dynamically load the audit-logs module at runtime
      const auditLogsModule = require('@strapi/audit-logs/server/src');
      const module = auditLogsModule.default || auditLogsModule;
      
      // Register audit logs module content types
      const contentTypes = module.contentTypes;
      for (const [key, contentType] of Object.entries(contentTypes)) {
        (strapi.contentTypes as any)[`audit-logs::${key}`] = (contentType as any).schema;
      }
      
      // Register audit logs services
      const services = module.services;
      for (const [key, service] of Object.entries(services)) {
        (strapi.services as any)[`audit-logs::${key}`] = (service as any)({ strapi });
      }
      
      // Register audit logs controllers
      const controllers = module.controllers;
      for (const [key, controller] of Object.entries(controllers)) {
        (strapi.controllers as any)[`audit-logs::${key}`] = controller;
      }
    } catch (error) {
      // Audit logs module not available, skip initialization
      strapi.log.debug('Audit logs module not available');
    }
  },
  
  async bootstrap(strapi: Core.Strapi) {
    try {
      const auditLogsModule = require('@strapi/audit-logs/server/src');
      const module = auditLogsModule.default || auditLogsModule;
      
      if (module.bootstrap) {
        await module.bootstrap({ strapi });
      }
    } catch (error) {
      // Audit logs module not available, skip bootstrap
      strapi.log.debug('Audit logs module not available for bootstrap');
    }
  },
});
