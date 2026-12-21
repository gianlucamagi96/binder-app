import { All, Controller, Logger, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { createMcpHandler } from '@modelcontextprotocol/server';
import { toNodeHandler, type NodeMcpRequestHandler } from '@modelcontextprotocol/node';
import { McpToolsService } from './mcp-tools.service';

/**
 * Endpoint unico del server MCP (Streamable HTTP, senza stato). Un'istanza
 * di McpServer per richiesta, costruita per l'utente del token che
 * McpAuthMiddleware ha già verificato. I client della revisione 2026-07-28 e
 * quelli 2025 (initialize) sono serviti entrambi; GET e DELETE rispondono 405.
 */
@Controller('mcp')
export class McpController {
  private readonly logger = new Logger('Mcp');
  private readonly handle: NodeMcpRequestHandler;

  constructor(tools: McpToolsService) {
    const onerror = (error: Error) => this.logger.warn(`Richiesta MCP rifiutata: ${error.message}`);
    this.handle = toNodeHandler(
      createMcpHandler(({ authInfo }) => tools.createServer(authInfo), { onerror }),
      { onerror },
    );
  }

  @All()
  async serve(@Req() req: Request, @Res() res: Response) {
    await this.handle(req, res, req.body);
  }
}
