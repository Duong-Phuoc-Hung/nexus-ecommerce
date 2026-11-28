import { Warehouse } from '../../domain/entities/Warehouse';
import { IInventoryRepository } from '../../domain/repositories/IInventoryRepository';

export interface CreateWarehouseRequest {
  code: string;
  name: string;
  address: string;
  city: string;
}

export class CreateWarehouseUseCase {
  constructor(private readonly inventoryRepository: IInventoryRepository) {}

  public async execute(request: CreateWarehouseRequest) {
    const { code, name, address, city } = request;

    if (!code || !code.trim()) {
      throw new Error('Mã kho (code) không được để trống.');
    }
    if (!name || !name.trim()) {
      throw new Error('Tên kho (name) không được để trống.');
    }

    const cleanCode = code.trim().toUpperCase();
    const existing = await this.inventoryRepository.findWarehouseByCode(cleanCode);
    if (existing) {
      throw new Error(`Kho với mã "${cleanCode}" đã tồn tại trong hệ thống.`);
    }

    const warehouse = new Warehouse({
      code: cleanCode,
      name: name.trim(),
      address: (address || '').trim(),
      city: (city || '').trim(),
      isActive: true,
    });

    const saved = await this.inventoryRepository.createWarehouse(warehouse);
    return saved.toResponseDto();
  }
}
