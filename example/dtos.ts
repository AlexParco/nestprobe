import { IsString, IsNotEmpty, IsNumber, Min, IsOptional, IsArray, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';
import { MsProperty } from '../src/index.js';

export class FindProductRequest {
  @IsString()
  @IsNotEmpty()
  @MsProperty({ description: 'Product unique ID', example: '507f1f77bcf86cd799439011' })
  productId!: string;

  @IsString()
  @IsNotEmpty()
  @MsProperty({ description: 'Company ID for multi-tenancy', example: 'company-001' })
  companyId!: string;
}

export class FindProductResponse {
  @MsProperty({ description: 'Product ID' })
  productId!: string;

  @MsProperty({ description: 'Product name', example: 'Coca Cola 350ml' })
  name!: string;

  @MsProperty({ description: 'Unit price', example: 2500 })
  price!: number;

  @MsProperty({ description: 'Is product active', example: true })
  active!: boolean;
}

export class CreateProductRequest {
  @IsString()
  @IsNotEmpty()
  @MsProperty({ description: 'Product name', example: 'Pepsi 350ml' })
  name!: string;

  @IsNumber()
  @Min(0)
  @MsProperty({ description: 'Unit price', example: 1800 })
  price!: number;

  @IsString()
  @IsNotEmpty()
  @MsProperty({ description: 'Company ID', example: 'company-001' })
  companyId!: string;
}

export class ListProductsRequest {
  @MsProperty({ description: 'Company ID', example: 'company-001' })
  companyId!: string;

  @MsProperty({ description: 'Page number', example: 1, required: false })
  page!: number;

  @MsProperty({ description: 'Items per page', example: 20, required: false })
  limit!: number;
}

// --- Nested DTOs for testing schema rendering ---

export class OrderAddress {
  @MsProperty({ description: 'Street name', example: 'Av. Corrientes 1234' })
  street!: string;

  @MsProperty({ description: 'City', example: 'Buenos Aires' })
  city!: string;

  @MsProperty({ description: 'ZIP code', example: 'C1043' })
  zipCode!: string;
}

export class OrderItem {
  @MsProperty({ description: 'Product ID', example: 'P001' })
  productId!: string;

  @MsProperty({ description: 'Quantity', example: 3 })
  quantity!: number;

  @MsProperty({ description: 'Unit price at order time', example: 2500 })
  unitPrice!: number;
}

export class CreateOrderRequest {
  @MsProperty({ description: 'Company ID', example: 'company-001' })
  companyId!: string;

  @MsProperty({ description: 'Delivery address' })
  address!: OrderAddress;

  @MsProperty({ description: 'Order line items', isArray: true, items: OrderItem })
  items!: OrderItem[];

  @MsProperty({ description: 'Order total', example: 15000 })
  total!: number;

  @MsProperty({ description: 'Discount tags', isArray: true, type: 'string[]' })
  tags!: string[];
}
