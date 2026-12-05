export function catalogController(service) {
  return {
    async occasions() { return { data: await service.list('occasions') }; },
    async styles() { return { data: await service.list('styles') }; }
  };
}
