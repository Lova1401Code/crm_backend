import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { PasswordHasherService } from '../../infrastructure/security/password-hasher.service';
import { TokenService } from '../../infrastructure/security/token.service';
import {
  UnauthorizedError,
  ValidationError,
  NotFoundError,
} from '../../common/domain/domain-error';
import { serializeUser } from '../../common/utils/serializers';

export type PublicUser = ReturnType<typeof serializeUser>;

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly hasher: PasswordHasherService,
    private readonly tokens: TokenService,
  ) {}

  async login(email: string, password: string) {
    if (!email || !password) throw new ValidationError('Email et mot de passe requis');
    const user = await this.prisma.user.findUnique({ where: { email } });
    if (!user) throw new UnauthorizedError('Identifiants invalides');
    if (user.status === 'DISABLED') throw new UnauthorizedError('Compte désactivé');
    if (!this.hasher.compare(password, user.password)) {
      throw new UnauthorizedError('Identifiants invalides');
    }
    const token = this.tokens.encode({ sub: user.id, role: user.role });
    return { token, user: serializeUser(user) };
  }

  async getProfile(userId: string): Promise<PublicUser> {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundError('Utilisateur introuvable');
    return serializeUser(user);
  }

  async logout() {
    return;
  }
}
