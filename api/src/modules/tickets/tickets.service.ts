import { Injectable, NotFoundException } from '@nestjs/common';
import { TicketPriority } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { SequenceService } from '../../common/sequence.service';
import { NotificationsService } from '../notifications/notifications.service';

@Injectable()
export class TicketsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly seq: SequenceService,
    private readonly notify: NotificationsService,
  ) {}

  departments() {
    return this.prisma.ticketDepartment.findMany({ where: { hidden: false } });
  }

  async create(
    clientId: string,
    userId: string,
    dto: { departmentId: string; subject: string; message: string; serviceId?: string; priority?: TicketPriority },
  ) {
    const ticketNo = await this.seq.next('ticket');
    const ticket = await this.prisma.ticket.create({
      data: {
        ticketNo,
        clientId,
        userId,
        departmentId: dto.departmentId,
        serviceId: dto.serviceId,
        subject: dto.subject,
        priority: dto.priority || 'MEDIUM',
        replies: { create: { userId, isStaff: false, message: dto.message } },
      },
      include: { replies: true, department: true },
    });
    return ticket;
  }

  async list(where: { clientId?: string; departmentId?: string; status?: string }, page = 1, pageSize = 20) {
    const [items, total] = await this.prisma.$transaction([
      this.prisma.ticket.findMany({
        where: where as object,
        orderBy: { lastReplyAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: { department: true, service: true },
      }),
      this.prisma.ticket.count({ where: where as object }),
    ]);
    return { items, total, page, pageSize };
  }

  async detail(id: string, clientId?: string) {
    const t = await this.prisma.ticket.findUnique({
      where: { id },
      include: {
        replies: { include: { attachments: true, user: { select: { id: true, displayName: true, email: true, type: true } } } },
        department: true,
        service: true,
      },
    });
    if (!t || (clientId && t.clientId !== clientId)) throw new NotFoundException('TICKET_NOT_FOUND');
    return t;
  }

  async reply(id: string, userId: string, isStaff: boolean, message: string, clientId?: string) {
    await this.detail(id, clientId);
    await this.prisma.ticketReply.create({ data: { ticketId: id, userId, isStaff, message } });
    await this.prisma.ticket.update({
      where: { id },
      data: {
        lastReplyAt: new Date(),
        status: isStaff ? 'ANSWERED' : 'CUSTOMER_REPLY',
      },
    });
    return this.detail(id, clientId);
  }

  async close(id: string, clientId?: string) {
    await this.detail(id, clientId);
    return this.prisma.ticket.update({ where: { id }, data: { status: 'CLOSED' } });
  }
}
