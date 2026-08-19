import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import PDFDocument from 'pdfkit';
import { PrismaService } from '../../prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';

@Injectable()
export class InvoicesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
  ) {}

  async list(where: Prisma.InvoiceWhereInput, page = 1, pageSize = 20) {
    const [items, total] = await this.prisma.$transaction([
      this.prisma.invoice.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: { items: true, payments: true },
      }),
      this.prisma.invoice.count({ where }),
    ]);
    return { items, total, page, pageSize };
  }

  async detail(id: string, clientId?: string) {
    const inv = await this.prisma.invoice.findUnique({
      where: { id },
      include: { items: true, payments: true, client: true },
    });
    if (!inv || (clientId && inv.clientId !== clientId)) throw new NotFoundException('INVOICE_NOT_FOUND');
    return inv;
  }

  async pdf(id: string, clientId?: string): Promise<Buffer> {
    const inv = await this.detail(id, clientId);
    const company = (await this.settings.get<string>('company.name')) || 'CloudWing';
    return new Promise((resolve, reject) => {
      const doc = new PDFDocument({ size: 'A4', margin: 48 });
      const chunks: Buffer[] = [];
      doc.on('data', (c: Buffer) => chunks.push(c));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);
      doc.fontSize(20).text(company, { align: 'left' });
      doc.moveDown();
      doc.fontSize(14).text(`Invoice ${inv.invoiceNo}`);
      doc.fontSize(10).text(`Status: ${inv.status}`);
      doc.text(`Date: ${inv.createdAt.toISOString().slice(0, 10)}`);
      doc.text(`Due: ${inv.dueDate.toISOString().slice(0, 10)}`);
      doc.moveDown();
      doc.text(`Bill to: ${inv.client.contactName || inv.client.clientNo}`);
      doc.moveDown();
      inv.items.forEach((it) => {
        doc.text(`${it.description}    ${it.amount.toString()} ${inv.currency}`);
      });
      doc.moveDown();
      doc.fontSize(12).text(`Subtotal: ${inv.subtotal}`);
      doc.text(`Discount: ${inv.discount}`);
      doc.text(`Tax: ${inv.tax}`);
      doc.text(`Total: ${inv.total} ${inv.currency}`);
      doc.text(`Paid: ${inv.amountPaid}`);
      doc.end();
    });
  }
}
