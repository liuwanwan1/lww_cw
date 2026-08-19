import { Injectable } from '@nestjs/common';
import { KycStatus, KycType } from '@prisma/client';
import { encrypt, maskIdNumber } from '../../common/crypto';
import { PrismaService } from '../../prisma/prisma.service';

@Injectable()
export class KycService {
  constructor(private readonly prisma: PrismaService) {}

  async submit(
    clientId: string,
    dto: {
      type: KycType;
      realName?: string;
      idType?: string;
      idNumber?: string;
      companyName?: string;
      businessLicense?: string;
      legalPerson?: string;
      documents?: unknown;
    },
  ) {
    const ocr = await this.runOcr(dto);
    const face = await this.runFace(dto);
    const row = await this.prisma.kycVerification.create({
      data: {
        clientId,
        type: dto.type,
        status: 'PENDING',
        realName: dto.realName,
        idType: dto.idType,
        idNumberEnc: dto.idNumber ? encrypt(dto.idNumber) : null,
        companyName: dto.companyName,
        businessLicense: dto.businessLicense,
        legalPerson: dto.legalPerson,
        documents: dto.documents as object,
        ocrPayload: ocr,
        facePayload: face,
        faceVerified: Boolean(face['verified']),
      },
    });
    await this.prisma.client.update({ where: { id: clientId }, data: { kycStatus: 'PENDING' } });
    return { ...row, idNumber: dto.idNumber ? maskIdNumber(dto.idNumber) : null };
  }

  async mine(clientId: string) {
    return this.prisma.kycVerification.findFirst({
      where: { clientId },
      orderBy: { createdAt: 'desc' },
    });
  }

  async review(id: string, reviewerId: string, status: Extract<KycStatus, 'APPROVED' | 'REJECTED'>, reason?: string) {
    const row = await this.prisma.kycVerification.update({
      where: { id },
      data: { status, rejectReason: reason, reviewedById: reviewerId, reviewedAt: new Date() },
    });
    await this.prisma.client.update({ where: { id: row.clientId }, data: { kycStatus: status } });
    return row;
  }

  /** 预留：身份证 OCR 厂商接口 */
  private async runOcr(dto: { idNumber?: string; realName?: string }) {
    return { provider: 'reserved', matched: Boolean(dto.idNumber && dto.realName) };
  }

  /** 预留：人脸核身厂商接口 */
  private async runFace(dto: { realName?: string }) {
    return { provider: 'reserved', verified: false, name: dto.realName || null };
  }
}
