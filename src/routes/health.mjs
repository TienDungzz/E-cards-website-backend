export function registerHealthRoutes(app, controller) {
  app.get('/health', controller.health);
  app.get('/ready', controller.ready);
}
