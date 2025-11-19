import { Controller, Get, Request, UseGuards } from '@nestjs/common';
import { ClerkAuthGuard } from './clerk-auth.guard';

@Controller('me')
@UseGuards(ClerkAuthGuard)
export class MeController {
    @Get()
    getProfile(@Request() req: any) {
        return {
            user: req.user,
            message: 'You are authenticated!',
        };
    }
}
