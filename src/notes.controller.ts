import { Body, Controller, Get, Post } from '@nestjs/common';
import { PrismaService } from './prisma.service';

@Controller('notes')
export class NotesController {
  constructor(private readonly db: PrismaService) {}
  @Get()
  list() {
    return this.db.note.findMany({ orderBy: { id: 'desc' }, take: 20 });
  }
  @Post()
  create(@Body() body: { text?: string }) {
    return this.db.note.create({ data: { text: String(body?.text ?? '').slice(0, 200) } });
  }
}
