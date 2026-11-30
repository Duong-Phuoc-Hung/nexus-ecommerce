export interface WarehouseProps {
  id?: string;
  code: string;
  name: string;
  address: string;
  city: string;
  isActive?: boolean;
  createdAt?: Date;
  updatedAt?: Date;
}

/**
 * Domain Entity: Warehouse
 * Quản lý các kho bãi vật lý của hệ thống Nexus E-Commerce (SRS 3.6.1).
 */
export class Warehouse {
  private readonly _id?: string;
  private readonly _code: string;
  private _name: string;
  private _address: string;
  private _city: string;
  private _isActive: boolean;
  private readonly _createdAt: Date;
  private _updatedAt: Date;

  constructor(props: WarehouseProps) {
    if (!props.code || !props.code.trim()) {
      throw new Error('Mã kho (code) không được để trống.');
    }
    if (!props.name || !props.name.trim()) {
      throw new Error('Tên kho (name) không được để trống.');
    }

    this._id = props.id;
    this._code = props.code.trim().toUpperCase();
    this._name = props.name.trim();
    this._address = (props.address || '').trim();
    this._city = (props.city || '').trim();
    this._isActive = props.isActive !== undefined ? props.isActive : true;
    this._createdAt = props.createdAt || new Date();
    this._updatedAt = props.updatedAt || new Date();
  }

  public get id(): string | undefined {
    return this._id;
  }

  public get code(): string {
    return this._code;
  }

  public get name(): string {
    return this._name;
  }

  public get address(): string {
    return this._address;
  }

  public get city(): string {
    return this._city;
  }

  public get isActive(): boolean {
    return this._isActive;
  }

  public get createdAt(): Date {
    return this._createdAt;
  }

  public get updatedAt(): Date {
    return this._updatedAt;
  }

  public updateInfo(name?: string, address?: string, city?: string): void {
    if (name && name.trim()) this._name = name.trim();
    if (address !== undefined) this._address = address.trim();
    if (city !== undefined) this._city = city.trim();
    this._updatedAt = new Date();
  }

  public setActive(active: boolean): void {
    this._isActive = active;
    this._updatedAt = new Date();
  }

  public toResponseDto() {
    return {
      id: this._code,
      numericId: this._id,
      code: this._code,
      name: this._name,
      address: this._address,
      city: this._city,
      isActive: this._isActive,
      createdAt: this._createdAt,
      updatedAt: this._updatedAt,
    };
  }
}
