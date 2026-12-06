import { Module } from '@nestjs/common';
import { ServeStaticModule } from '@nestjs/serve-static';
import { join } from 'path';
import { DbController } from './db.controller';
import { HealthController } from './health.controller';
import { NotesController } from './notes.controller';
import { PrismaService } from './prisma.service';

@Module({
  imports: [ServeStaticModule.forRoot({ rootPath: join(__dirname, '..', 'web', 'dist'), exclude: ['/api{/*path}', '/healthz'] })],
  controllers: [HealthController, NotesController, DbController],
  providers: [PrismaService],
})
export class AppModule {}
