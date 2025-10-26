import type { Core } from '@strapi/types';
import contentTypes from './content-types';
import services from './services';
import controllers from './controllers';
import routes from './routes';
import { createAuditDecorator } from './services/entity-service-decorator';

export default {
  contentTypes,
  services,
  controllers,
  routes,
  
  async bootstrap({ strapi }: { strapi: Core.Strapi }) {
    // Decorate entity service to intercept Content API operations
    (strapi.entityService as any).decorate(createAuditDecorator(strapi));
  },
};
