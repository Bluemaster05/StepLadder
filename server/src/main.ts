import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import helmet from 'helmet';
import { ValidationPipe } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import { DbLogger } from './logging/dbLogger';
import { LogSourceEnum } from './logging/enums/logSource.enum';
import { useNestLoggerForGradingCore } from './logging/gradingCoreLogger';

async function bootstrap() {
  // Before the app starts, so the grading core's startup lines are buffered with Nest's
  useNestLoggerForGradingCore();
  // Logs from startup are held until the database logger takes over
  const app = await NestFactory.create(AppModule, { bufferLogs: true });
  app.useLogger(new DbLogger(LogSourceEnum.API));

  app.use(cookieParser());
  app.use(helmet());
  app.enableCors({
    // Comma-separated list of client origins allowed to send credentialed requests
    origin: (process.env.CORS_ORIGIN ?? 'http://localhost:3000')
      .split(',')
      .map((origin) => origin.trim()),
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
    credentials: true,
  });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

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
