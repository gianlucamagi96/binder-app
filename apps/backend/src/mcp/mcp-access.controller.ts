import { Body, Controller, Delete, Get, Param, Post, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { SafeUser } from '../auth/types/jwt-payload.type';
import { CreatePersonalTokenDto } from './dto';
import { McpGrantsService } from './mcp-grants.service';
import { SCOPE_DESCRIPTIONS, mcpResourceUrl } from './mcp.config';

/** Gestione dall'app degli accessi dei connettori: token personali e app collegate. */
@Controller('mcp-access')
@UseGuards(JwtAuthGuard)
export class McpAccessController {
  constructor(private readonly grants: McpGrantsService) {}

  @Get()
  async list(@CurrentUser() user: SafeUser) {
    return {
      serverUrl: mcpResourceUrl(),
      scopes: Object.entries(SCOPE_DESCRIPTIONS).map(([scope, description]) => ({ scope, description })),
      grants: await this.grants.list(user.id),
    };
  }

  @Post('tokens')
  createToken(@CurrentUser() user: SafeUser, @Body() dto: CreatePersonalTokenDto) {
    return this.grants.createPersonalToken(user.id, dto);
  }

  @Delete(':id')
  revoke(@CurrentUser() user: SafeUser, @Param('id') id: string) {
    return this.grants.revoke(user.id, id);
  }
}
