import { Injectable } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';

/**
 * Come JwtAuthGuard, ma la richiesta passa anche senza sessione valida:
 * l'utente è null. Per le rotte pubbliche che si arricchiscono con i dati
 * dell'utente (la ricerca nel catalogo con i suoi tag personali).
 */
@Injectable()
export class OptionalJwtAuthGuard extends AuthGuard('jwt') {
  handleRequest<TUser>(_error: unknown, user: TUser | false): TUser | null {
    return user || null;
  }
}
