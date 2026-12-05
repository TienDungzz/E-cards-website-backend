export function registrationController(service) {
  return {
    async register(request, reply) {
      const result = await service.register(request.body);
      return reply.code(201).send({ data: result });
    },
    async verifyEmail(request, reply) {
      await service.verifyEmail(request.body.token);
      return reply.code(204).send();
    }
  };
}
