import {
  IWarehouseTransferRepository,
  WarehouseTransferSearchCriteria,
} from '../../domain/repositories/IWarehouseTransferRepository';

export class ListWarehouseTransfersUseCase {
  constructor(private readonly warehouseTransferRepository: IWarehouseTransferRepository) {}

  public async execute(criteria: WarehouseTransferSearchCriteria) {
    const pageResult = await this.warehouseTransferRepository.search(criteria);
    return {
      items: pageResult.items.map((item) => item.toResponseDto()),
      total: pageResult.total,
      page: pageResult.page,
      limit: pageResult.limit,
      totalPages: pageResult.totalPages,
    };
  }
}
