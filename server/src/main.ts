import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';
import helmet from 'helmet';
import { createValidationPipe } from './common/validation/validationExceptionFactory';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import { DbLogger } from './logging/dbLogger';
import { LogSourceEnum } from './logging/enums/logSource.enum';
import { trustProxySetting } from './common/functions/trustProxy';
import { applyAgentBodyLimits } from './agent-access/bodyLimits';
import { checkSecrets } from './common/functions/checkSecrets';

async function bootstrap() {
  checkSecrets();
  // Logs from startup are held until the database logger takes over
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    bufferLogs: true,
    // Live log streams and playground terminals stay open for as long as a page does, so
    // shutting down closes them instead of waiting
    forceCloseConnections: true,
  });
  app.useLogger(new DbLogger(LogSourceEnum.API));
  // On SIGTERM/SIGINT, let platform jobs in progress finish and close DB/Redis connections
  app.enableShutdownHooks();
  const trustProxy = trustProxySetting();
  if (trustProxy !== null) app.set('trust proxy', trustProxy);

  app.use(cookieParser());
  applyAgentBodyLimits(app);
  app.use(helmet());
  app.enableCors({
    // Comma-separated list of client origins allowed to send credentialed requests
    origin: (process.env.CORS_ORIGIN ?? 'http://localhost:3000')
      .split(',')
      .map((origin) => origin.trim()),
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
    credentials: true,
    // Has the name to save a downloaded file under
    exposedHeaders: ['Content-Disposition'],
  });

  app.useGlobalPipes(createValidationPipe());

  app.setGlobalPrefix('api');

  const config = new DocumentBuilder()
    .setTitle('StepLadder Backend API')
    .setDescription('Backend for the StepLadder assignment platform')
    .setVersion('1.0')
    .addCookieAuth(
      'access_token',
      { type: 'apiKey', in: 'cookie', name: 'access_token' },
      'access_token',
    )
    .addApiKey(
      {
        type: 'apiKey',
        name: 'X-API-Key',
        in: 'header',
      },
      'api-key',
    )
    .build();
  // API docs are for development only; production doesn't publish them
  if (process.env.NODE_ENV !== 'production') {
    const document = () => SwaggerModule.createDocument(app, config);
    SwaggerModule.setup('api', app, document, {
      jsonDocumentUrl:
        process.env.NODE_ENV === 'develop' ? '/api-json' : undefined,
    });
  }

  await app.listen(process.env.PORT ?? 4000);
}
bootstrap();
