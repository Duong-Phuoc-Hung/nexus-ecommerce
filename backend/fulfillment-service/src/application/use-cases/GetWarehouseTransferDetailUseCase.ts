import { IWarehouseTransferRepository } from '../../domain/repositories/IWarehouseTransferRepository';

export class GetWarehouseTransferDetailUseCase {
  constructor(private readonly warehouseTransferRepository: IWarehouseTransferRepository) {}

  public async execute(idOrCode: string) {
    if (!idOrCode || !idOrCode.trim()) {
      throw new Error('Mã hoặc ID phiếu điều chuyển không được để trống.');
    }

    const clean = idOrCode.trim();
    let transfer = await this.warehouseTransferRepository.findById(clean);
    if (!transfer) {
      transfer = await this.warehouseTransferRepository.findByCode(clean);
    }

    if (!transfer) {
      throw new Error(`Không tìm thấy phiếu điều chuyển "${idOrCode}".`);
    }

    return transfer.toResponseDto();
  }
}
