/** The versioned HTTP contract for the job server's core API. */
export const openApiDocument = {
  openapi: '3.1.0',
  info: {
    title: 'OpenFal job server API',
    version: '1.0.0',
    description: 'Submit and monitor local image, video and audio jobs.',
  },
  jsonSchemaDialect: 'https://json-schema.org/draft/2020-12/schema',
  security: [{ bearerAuth: [] }, {}],
  paths: {
    '/openapi.json': {
      get: {
        operationId: 'getOpenApiDocument',
        summary: 'Get this API contract',
        responses: {
          '200': {
            description: 'The OpenAPI 3.1 contract.',
            content: { 'application/json': { schema: { type: 'object' } } },
          },
        },
      },
    },
    '/v1/models': {
      get: {
        operationId: 'listModels',
        summary: 'List available models',
        responses: {
          '200': {
            description: 'Available models and their input fields.',
            content: { 'application/json': { schema: { type: 'object', required: ['models'], properties: { models: { type: 'array', items: { $ref: '#/components/schemas/Model' } } } } } },
          },
          '401': { $ref: '#/components/responses/Unauthorized' },
        },
      },
    },
    '/v1/jobs': {
      get: {
        operationId: 'listJobs',
        summary: 'List jobs',
        parameters: [{ name: 'limit', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 500, default: 50 } }],
        responses: {
          '200': {
            description: 'Newest jobs first.',
            content: { 'application/json': { schema: { type: 'object', required: ['jobs'], properties: { jobs: { type: 'array', items: { $ref: '#/components/schemas/Job' } } } } } },
          },
          '401': { $ref: '#/components/responses/Unauthorized' },
        },
      },
      post: {
        operationId: 'createJob',
        summary: 'Submit a job',
        parameters: [{ name: 'Idempotency-Key', in: 'header', description: 'Repeat-safe key. The request body must match when reused.', schema: { type: 'string', maxLength: 200 } }],
        requestBody: {
          required: true,
          content: { 'application/json': { schema: { $ref: '#/components/schemas/CreateJob' } } },
        },
        responses: {
          '201': { description: 'A new job was queued.', content: { 'application/json': { schema: { $ref: '#/components/schemas/Job' } } } },
          '200': { description: 'An existing job was returned for the idempotency key.', content: { 'application/json': { schema: { $ref: '#/components/schemas/Job' } } } },
          '400': { $ref: '#/components/responses/BadRequest' },
          '401': { $ref: '#/components/responses/Unauthorized' },
          '403': { $ref: '#/components/responses/Forbidden' },
          '404': { $ref: '#/components/responses/NotFound' },
          '409': { $ref: '#/components/responses/Conflict' },
          '413': { $ref: '#/components/responses/TooLarge' },
          '415': { $ref: '#/components/responses/UnsupportedMediaType' },
        },
      },
    },
    '/v1/jobs/{id}': {
      get: {
        operationId: 'getJob',
        summary: 'Get a job',
        parameters: [{ $ref: '#/components/parameters/JobId' }],
        responses: {
          '200': { description: 'The job.', content: { 'application/json': { schema: { $ref: '#/components/schemas/Job' } } } },
          '401': { $ref: '#/components/responses/Unauthorized' },
          '404': { $ref: '#/components/responses/NotFound' },
        },
      },
    },
    '/v1/jobs/{id}/cancel': {
      post: {
        operationId: 'cancelJob',
        summary: 'Cancel a queued or running job',
        parameters: [{ $ref: '#/components/parameters/JobId' }],
        responses: {
          '200': { description: 'The cancelled job.', content: { 'application/json': { schema: { $ref: '#/components/schemas/Job' } } } },
          '401': { $ref: '#/components/responses/Unauthorized' },
          '404': { $ref: '#/components/responses/NotFound' },
          '409': { $ref: '#/components/responses/Conflict' },
        },
      },
    },
    '/files/{folder}/{name}': {
      get: {
        operationId: 'getFile',
        summary: 'Download a result file',
        parameters: [
          { name: 'folder', in: 'path', required: true, schema: { type: 'string', pattern: '^[A-Za-z0-9_-][A-Za-z0-9._-]{0,120}$' } },
          { name: 'name', in: 'path', required: true, schema: { type: 'string', pattern: '^[A-Za-z0-9_-][A-Za-z0-9._-]{0,120}$' } },
          { name: 'Range', in: 'header', description: 'Optional byte range for media playback.', schema: { type: 'string', pattern: '^bytes=\\d*-\\d*$' } },
        ],
        responses: {
          '200': { description: 'The file.', content: { '*/*': { schema: { type: 'string', format: 'binary' } } } },
          '206': { description: 'The requested byte range.', content: { '*/*': { schema: { type: 'string', format: 'binary' } } } },
          '400': { $ref: '#/components/responses/BadRequest' },
          '401': { $ref: '#/components/responses/Unauthorized' },
          '404': { $ref: '#/components/responses/NotFound' },
          '416': { description: 'The requested byte range is not satisfiable.' },
        },
      },
    },
    '/login': {
      get: {
        operationId: 'getLoginPage',
        summary: 'Show the access-key sign-in page',
        description: 'Available when the access-key module is loaded. The API client form is the Bearer scheme.',
        security: [{}],
        responses: { '200': { description: 'HTML sign-in page.', content: { 'text/html': { schema: { type: 'string' } } } } },
      },
      post: {
        operationId: 'login',
        summary: 'Sign in with an access key',
        security: [{}],
        requestBody: { required: true, content: { 'application/x-www-form-urlencoded': { schema: { type: 'object', required: ['key'], properties: { key: { type: 'string', format: 'password' } } } } } },
        responses: {
          '303': { description: 'Signed in; redirects to the home page.' },
          '401': { description: 'The access key is invalid.', content: { 'text/html': { schema: { type: 'string' } } } },
          '404': { $ref: '#/components/responses/NotFound' },
        },
      },
    },
  },
  components: {
    securitySchemes: { bearerAuth: { type: 'http', scheme: 'bearer', description: 'An access key from OPENFAL_API_KEYS.' } },
    parameters: { JobId: { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } } },
    responses: {
      BadRequest: { description: 'The request is invalid.', content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } } },
      Unauthorized: { description: 'Access-key authentication is required or invalid.', headers: { 'WWW-Authenticate': { schema: { type: 'string' }, example: 'Bearer' } }, content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } } },
      Forbidden: { description: 'The request origin or host is not allowed.', content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } } },
      NotFound: { description: 'The resource was not found.', content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } } },
      Conflict: { description: 'The request conflicts with the current job state or idempotency key.', content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } } },
      TooLarge: { description: 'The JSON request body is too large.', content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } } },
      UnsupportedMediaType: { description: 'The request must use application/json.', content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } } },
    },
    schemas: {
      Error: { type: 'object', required: ['error'], properties: { error: { type: 'string' } }, additionalProperties: false },
      Field: { type: 'object', required: ['type'], properties: { type: { type: 'string', enum: ['string', 'number', 'boolean', 'file'] }, description: { type: 'string' }, required: { type: 'boolean' }, default: {}, options: { type: 'array', items: { type: 'string' } }, min: { type: 'number' }, max: { type: 'number' }, multiline: { type: 'boolean' } }, additionalProperties: false },
      Model: { type: 'object', required: ['id', 'title', 'inputs'], properties: { id: { type: 'string' }, title: { type: 'string' }, description: { type: 'string' }, inputs: { type: 'object', additionalProperties: { $ref: '#/components/schemas/Field' } } }, additionalProperties: false },
      Input: { type: 'object', additionalProperties: { oneOf: [{ type: 'string' }, { type: 'number' }, { type: 'boolean' }] } },
      CreateJob: { type: 'object', required: ['model'], properties: { model: { type: 'string' }, input: { $ref: '#/components/schemas/Input' }, requestKey: { type: 'string', maxLength: 200 } }, additionalProperties: false },
      OutputFile: { type: 'object', required: ['url', 'name', 'contentType', 'bytes'], properties: { url: { type: 'string' }, name: { type: 'string' }, contentType: { type: 'string' }, bytes: { type: 'integer', minimum: 0 } }, additionalProperties: false },
      Output: { type: 'object', properties: { files: { type: 'array', items: { $ref: '#/components/schemas/OutputFile' } } }, additionalProperties: true },
      Job: { type: 'object', required: ['id', 'model', 'input', 'status', 'createdAt'], properties: { id: { type: 'string', format: 'uuid' }, model: { type: 'string' }, input: { $ref: '#/components/schemas/Input' }, status: { type: 'string', enum: ['queued', 'running', 'succeeded', 'failed', 'cancelled'] }, createdAt: { type: 'string', format: 'date-time' }, startedAt: { type: 'string', format: 'date-time' }, finishedAt: { type: 'string', format: 'date-time' }, output: { $ref: '#/components/schemas/Output' }, error: { type: 'string' }, requestKey: { type: 'string' } }, additionalProperties: false },
    },
  },
} as const;
