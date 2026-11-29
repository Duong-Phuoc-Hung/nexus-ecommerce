// Header chuẩn: request có body gửi `Content-Type: application/json`;
// route private gửi thêm `Authorization: Bearer <JWT>` (nhập ở nút Authorize).
const jsonResponse = (description: string, example: unknown) => ({
  description,
  content: { 'application/json': { example } },
});
const errorResponse = (description: string, error: string) =>
  jsonResponse(description, { success: false, error });
const unauthorized = errorResponse(
  'Thiếu hoặc sai token (401 Unauthorized)',
  'Authentication required.',
);
const forbidden = errorResponse(
  'Không đủ quyền (403 Forbidden)',
  'Forbidden: missing permission "ROLE.VIEW".',
);
const PUBLIC = 'Route PUBLIC: không cần token.';
const PRIVATE = 'Route PRIVATE: bắt buộc header `Authorization: Bearer <JWT>`.';

const commonComponents = {
  securitySchemes: {
    BearerAuth: {
      type: 'http',
      scheme: 'bearer',
      bearerFormat: 'JWT',
      description: 'Nhập JWT token sau khi đăng nhập (không cần gõ Bearer)',
    },
  },
};

export const userSpec = {
  openapi: '3.0.0',
  info: {
    title: 'Nexus - User & Authentication Service',
    version: '1.0.0',
    description:
      'Dịch vụ quản lý Người dùng, Đăng nhập (Auth) & Phân quyền (RBAC). Hỗ trợ UUID và tìm kiếm theo Email.',
  },
  servers: [{ url: '/', description: 'API Gateway (Same Origin)' }],
  components: commonComponents,
  paths: {
    '/api/v1/auth/login': {
      post: {
        tags: ['Authentication'],
        summary: 'Đăng nhập tài khoản',
        description: `${PUBLIC} Method: POST. Header: Content-Type: application/json. Đăng nhập bằng Email và Password, trả về thông tin User kèm JWT Token (hạn 8 giờ). Sai mật khẩu 5 lần sẽ bị khóa tài khoản (423). Tài khoản mẫu (Mật khẩu: 123456): admin@gmail.com (Admin), seller@gmail.com (Seller), buyer@gmail.com (Buyer), staff@gmail.com (Support Staff).`,
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['email', 'password'],
                properties: {
                  email: { type: 'string', example: 'buyer@gmail.com' },
                  password: { type: 'string', example: '123456' },
                },
              },
            },
          },
        },
        responses: {
          200: jsonResponse('Đăng nhập thành công', {
            success: true,
            data: {
              token: '<JWT>',
              user: {
                id: 'a0000000-0000-0000-0000-000000000003',
                email: 'buyer@gmail.com',
                fullName: 'Nguyễn Văn Buyer',
                role: 'BUYER',
                status: 'ACTIVE',
                reputationScore: 100,
                permissions: ['AUTH.LOGIN', 'PROFILE.VIEW'],
              },
            },
          }),
          401: errorResponse('Sai email hoặc mật khẩu', 'Invalid email or password.'),
          423: errorResponse(
            'Tài khoản bị khóa do nhập sai nhiều lần',
            'Account is locked. Please try again later.',
          ),
        },
      },
    },
    '/api/v1/auth/send-otp': {
      post: {
        tags: ['Authentication'],
        summary: 'Gửi mã OTP xác thực đăng ký đến Gmail',
        description: `${PUBLIC} Method: POST. Header: Content-Type: application/json. Gửi mã OTP 6 số ngẫu nhiên qua Gmail SMTP (thời hạn 5 phút). Kiểm tra trùng lặp email trước khi gửi. Áp dụng Cooldown 60s giữa các lần gửi và giới hạn tối đa 5 lần/giờ cho mỗi email. Trường devOtp chỉ được xuất trong môi trường test nội bộ.`,
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['email'],
                properties: {
                  email: { type: 'string', example: 'nguyen.buyer@gmail.com' },
                  fullName: { type: 'string', example: 'Nguyễn Văn Buyer' },
                },
              },
            },
          },
        },
        responses: {
          200: jsonResponse('Gửi OTP thành công', {
            success: true,
            message:
              'Mã xác thực OTP đã được gửi đến hòm thư Gmail của bạn. Vui lòng kiểm tra hộp thư (kể cả mục Spam).',
          }),
          400: errorResponse('Dữ liệu không hợp lệ', 'Định dạng email không hợp lệ.'),
          409: errorResponse('Email đã tồn tại', 'Email này đã được đăng ký trong hệ thống.'),
          429: errorResponse(
            'Quá nhiều yêu cầu OTP (Rate Limit / Cooldown)',
            'Vui lòng đợi 60 giây trước khi yêu cầu gửi lại mã OTP mới.',
          ),
        },
      },
    },
    '/api/v1/auth/register': {
      post: {
        tags: ['Authentication'],
        summary: 'Đăng ký tài khoản mới',
        description: `${PUBLIC} Method: POST. Header: Content-Type: application/json. Tài khoản mới mặc định có vai trò BUYER. email bắt buộc đúng định dạng, fullName tối đa 100 ký tự, password tối thiểu 6 ký tự. Nếu đã yêu cầu gửi OTP, bắt buộc truyền trường otp để hoàn tất xác thực.`,
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['email', 'fullName', 'password'],
                properties: {
                  email: { type: 'string', example: 'khachhangmoi@gmail.com' },
                  fullName: { type: 'string', example: 'Nguyễn Văn A' },
                  password: { type: 'string', example: 'Password@123' },
                  phone: { type: 'string', example: '0912345678' },
                  otp: {
                    type: 'string',
                    example: '123456',
                    description: 'Mã xác thực OTP 6 số đã gửi qua Gmail',
                  },
                },
              },
            },
          },
        },
        responses: {
          201: jsonResponse('Đăng ký thành công', {
            success: true,
            data: {
              id: '5b0f6a0e-0c2e-4a5e-9d55-1d0c1f4f7a10',
              email: 'khachhangmoi@gmail.com',
              fullName: 'Nguyễn Văn A',
              role: 'BUYER',
              status: 'ACTIVE',
              reputationScore: 100,
            },
          }),
          400: errorResponse('Dữ liệu không hợp lệ', 'A valid email is required.'),
          409: errorResponse('Email đã tồn tại', 'An account with this email already exists.'),
        },
      },
    },
    '/api/v1/auth/forgot-password': {
      post: {
        tags: ['Authentication'],
        summary: 'Yêu cầu đặt lại mật khẩu',
        description: `${PUBLIC} Method: POST. Header: Content-Type: application/json. Luôn trả 200 dù email có tồn tại hay không. Ngoài môi trường production, response kèm resetToken (hạn 15 phút, dùng 1 lần) để demo.`,
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['email'],
                properties: {
                  email: { type: 'string', example: 'buyer@gmail.com' },
                },
              },
            },
          },
        },
        responses: {
          200: jsonResponse('Yêu cầu đã được ghi nhận', {
            success: true,
            message: 'If the account exists, password reset instructions will be sent.',
            resetToken: '<chỉ có khi không ở production>',
          }),
        },
      },
    },
    '/api/v1/auth/reset-password': {
      post: {
        tags: ['Authentication'],
        summary: 'Đặt lại mật khẩu mới bằng reset token',
        description: `${PUBLIC} Method: POST. Header: Content-Type: application/json. Dùng resetToken từ forgot-password (dùng 1 lần, hạn 15 phút). newPassword tối thiểu 6 ký tự.`,
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['token', 'newPassword'],
                properties: {
                  token: { type: 'string', example: 'paste-reset-token-here' },
                  newPassword: { type: 'string', example: 'NewPassword@123' },
                },
              },
            },
          },
        },
        responses: {
          200: jsonResponse('Đổi mật khẩu thành công', {
            success: true,
            message: 'Password has been reset.',
          }),
          400: errorResponse(
            'Token sai/hết hạn/đã dùng hoặc mật khẩu mới không hợp lệ',
            'Password reset token is invalid or expired.',
          ),
        },
      },
    },
    '/api/v1/auth/logout': {
      post: {
        tags: ['Authentication'],
        summary: 'Đăng xuất tài khoản',
        description: `Method: POST. Token bị thu hồi, dùng lại sẽ nhận 401.`,
        security: [{ BearerAuth: [] }],
        responses: {
          200: jsonResponse('Đăng xuất thành công', {
            success: true,
            data: { success: true, message: 'Logged out successfully.' },
          }),
          401: unauthorized,
        },
      },
    },
    '/api/v1/auth/roles': {
      get: {
        tags: ['Authentication'],
        summary: 'Danh sách các quyền (Permissions) theo vai trò',
        description: `Cần quyền ROLE.VIEW (ADMIN).`,
        security: [{ BearerAuth: [] }],
        responses: {
          200: jsonResponse('Thành công', {
            success: true,
            data: [{ role: 'BUYER', permissions: ['AUTH.LOGIN', 'PROFILE.VIEW'] }],
          }),
          401: unauthorized,
          403: forbidden,
        },
      },
    },
    '/api/v1/users/profile': {
      get: {
        tags: ['Users & Profile'],
        summary: 'Xem hồ sơ của chính mình (Từ JWT token)',
        description: `Cần quyền PROFILE.VIEW.`,
        security: [{ BearerAuth: [] }],
        responses: {
          200: jsonResponse('Thông tin cá nhân', {
            success: true,
            data: {
              id: 'a0000000-0000-0000-0000-000000000003',
              email: 'buyer@gmail.com',
              fullName: 'Nguyễn Văn Buyer',
              phone: '0901234567',
              role: 'BUYER',
              status: 'ACTIVE',
              reputationScore: 100,
            },
          }),
          401: unauthorized,
          403: forbidden,
        },
      },
      patch: {
        tags: ['Users & Profile'],
        summary: 'Cập nhật họ tên và số điện thoại của chính mình (P0 #2)',
        description: `Cần quyền PROFILE.UPDATE. Cho phép cập nhật fullName và phone thật. Số điện thoại được đối chiếu chống trùng lặp.`,
        security: [{ BearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  fullName: { type: 'string', example: 'Nguyễn Văn Buyer Mới' },
                  phone: { type: 'string', example: '0912345678' },
                },
              },
            },
          },
        },
        responses: {
          200: jsonResponse('Cập nhật thành công', {
            success: true,
            data: {
              id: 'a0000000-0000-0000-0000-000000000003',
              email: 'buyer@gmail.com',
              fullName: 'Nguyễn Văn Buyer Mới',
              phone: '0912345678',
              role: 'BUYER',
              status: 'ACTIVE',
              reputationScore: 100,
            },
          }),
          400: errorResponse(
            'Dữ liệu không hợp lệ',
            'Số điện thoại không đúng định dạng Việt Nam.',
          ),
          401: unauthorized,
          409: errorResponse(
            'Số điện thoại trùng lặp',
            'Số điện thoại này đã được đăng ký bởi tài khoản khác.',
          ),
        },
      },
    },
    '/api/v1/users/me/addresses': {
      get: {
        tags: ['Buyer Address Book'],
        summary: 'Lấy sổ địa chỉ nhận hàng của Buyer (P0 #3)',
        description: `Lấy danh sách địa chỉ đã lưu của chính Buyer (tối đa 5 địa chỉ). Luôn có tối đa 1 địa chỉ mặc định được ưu tiên lên đầu.`,
        security: [{ BearerAuth: [] }],
        responses: {
          200: jsonResponse('Danh sách địa chỉ', {
            success: true,
            data: [
              {
                id: 'addr_123',
                userId: 'usr_01',
                label: 'Nhà riêng',
                recipientName: 'Nguyễn Văn Buyer',
                phone: '0901234567',
                provinceCode: '79',
                provinceName: 'Thành phố Hồ Chí Minh',
                wardCode: '26734',
                wardName: 'Phường Bến Nghé',
                street: '123 Lê Lợi',
                note: 'Giao giờ hành chính',
                isDefault: true,
                createdAt: '2026-10-28T07:00:00.000Z',
              },
            ],
          }),
          401: unauthorized,
        },
      },
      post: {
        tags: ['Buyer Address Book'],
        summary: 'Tạo địa chỉ nhận hàng mới (P0 #4)',
        description: `Thêm địa chỉ mới theo chuẩn 2 cấp (Tỉnh/Thành -> Phường/Xã). Giới hạn tối đa 5 địa chỉ active. Địa chỉ đầu tiên tự động đặt làm mặc định.`,
        security: [{ BearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: [
                  'recipientName',
                  'phone',
                  'provinceCode',
                  'provinceName',
                  'wardCode',
                  'wardName',
                  'street',
                ],
                properties: {
                  label: { type: 'string', example: 'Nhà riêng' },
                  recipientName: { type: 'string', example: 'Nguyễn Văn Buyer' },
                  phone: { type: 'string', example: '0901234567' },
                  provinceCode: { type: 'string', example: '79' },
                  provinceName: { type: 'string', example: 'Thành phố Hồ Chí Minh' },
                  wardCode: { type: 'string', example: '26734' },
                  wardName: { type: 'string', example: 'Phường Bến Nghé' },
                  street: { type: 'string', example: '123 Lê Lợi' },
                  note: { type: 'string', example: 'Giao giờ hành chính' },
                  isDefault: { type: 'boolean', example: false },
                },
              },
            },
          },
        },
        responses: {
          201: jsonResponse('Tạo địa chỉ thành công', {
            success: true,
            data: { id: 'addr_new', isDefault: true },
          }),
          400: errorResponse(
            'Dữ liệu không hợp lệ',
            'Thiếu thông tin hoặc số điện thoại không hợp lệ.',
          ),
          401: unauthorized,
          422: errorResponse(
            'Vượt quá giới hạn',
            'ADDRESS_LIMIT_REACHED: Mỗi khách hàng chỉ được lưu tối đa 5 địa chỉ đang hoạt động.',
          ),
        },
      },
    },
    '/api/v1/users/me/addresses/{addressId}': {
      patch: {
        tags: ['Buyer Address Book'],
        summary: 'Cập nhật địa chỉ nhận hàng (P0 #5)',
        description: `Sửa địa chỉ thuộc sở hữu của Buyer. Không làm thay đổi snapshot trong các đơn hàng cũ đã đặt.`,
        security: [{ BearerAuth: [] }],
        parameters: [{ name: 'addressId', in: 'path', required: true, schema: { type: 'string' } }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  label: { type: 'string' },
                  recipientName: { type: 'string' },
                  phone: { type: 'string' },
                  street: { type: 'string' },
                  note: { type: 'string' },
                },
              },
            },
          },
        },
        responses: {
          200: jsonResponse('Cập nhật thành công', { success: true }),
          401: unauthorized,
          403: forbidden,
          404: errorResponse('Không tìm thấy', 'Địa chỉ không tồn tại.'),
        },
      },
      delete: {
        tags: ['Buyer Address Book'],
        summary: 'Xóa địa chỉ nhận hàng (P0 #6)',
        description: `Xóa địa chỉ. Nếu xóa đúng địa chỉ mặc định, tự động chuyển mặc định cho địa chỉ còn lại tạo sớm nhất.`,
        security: [{ BearerAuth: [] }],
        parameters: [{ name: 'addressId', in: 'path', required: true, schema: { type: 'string' } }],
        responses: {
          200: jsonResponse('Xóa thành công', {
            success: true,
            message: 'Địa chỉ đã được xóa thành công.',
          }),
          401: unauthorized,
          403: forbidden,
          404: errorResponse('Không tìm thấy', 'Địa chỉ không tồn tại.'),
        },
      },
    },
    '/api/v1/users/me/addresses/{addressId}/default': {
      put: {
        tags: ['Buyer Address Book'],
        summary: 'Đặt địa chỉ làm mặc định (P0 #7)',
        description: `Chuyển địa chỉ chỉ định thành mặc định duy nhất trong 1 giao dịch cơ sở dữ liệu.`,
        security: [{ BearerAuth: [] }],
        parameters: [{ name: 'addressId', in: 'path', required: true, schema: { type: 'string' } }],
        responses: {
          200: jsonResponse('Đặt mặc định thành công', { success: true }),
          401: unauthorized,
          403: forbidden,
          404: errorResponse('Không tìm thấy', 'Địa chỉ không tồn tại.'),
        },
      },
    },
    '/api/v1/users': {
      get: {
        tags: ['Users & Profile'],
        summary: 'Tra cứu & tìm kiếm danh sách người dùng (Support Staff & Admin)',
        description: `Cần quyền USER.VIEW (Role: SUPPORT_STAFF hoặc ADMIN). Hỗ trợ tìm kiếm từ khóa q, lọc theo email, vai trò (role), trạng thái (status), sắp xếp và phân trang.`,
        security: [{ BearerAuth: [] }],
        parameters: [
          {
            name: 'q',
            in: 'query',
            required: false,
            description: 'Từ khóa tìm kiếm theo tên, email, id, hoặc vai trò',
            schema: { type: 'string', example: 'Minh Anh' },
          },
          {
            name: 'email',
            in: 'query',
            required: false,
            description: 'Địa chỉ Email cần lọc chính xác',
            schema: { type: 'string', example: 'buyer@gmail.com' },
          },
          {
            name: 'role',
            in: 'query',
            required: false,
            description: 'Vai trò người dùng (BUYER, SELLER, SUPPORT_STAFF, ADMIN)',
            schema: { type: 'string', example: 'BUYER' },
          },
          {
            name: 'status',
            in: 'query',
            required: false,
            description: 'Trạng thái tài khoản (ACTIVE, SUSPENDED, PENDING_VERIFICATION)',
            schema: { type: 'string', example: 'ACTIVE' },
          },
          {
            name: 'page',
            in: 'query',
            required: false,
            description: 'Số trang (bắt đầu từ 1)',
            schema: { type: 'integer', default: 1, example: 1 },
          },
          {
            name: 'limit',
            in: 'query',
            required: false,
            description: 'Số lượng bản ghi trên một trang (tối đa 100)',
            schema: { type: 'integer', default: 10, example: 10 },
          },
          {
            name: 'sortBy',
            in: 'query',
            required: false,
            description: 'Trường sắp xếp (createdAt, fullName, email, reputationScore)',
            schema: {
              type: 'string',
              enum: ['createdAt', 'fullName', 'email', 'reputationScore'],
              default: 'createdAt',
            },
          },
          {
            name: 'sortOrder',
            in: 'query',
            required: false,
            description: 'Thứ tự sắp xếp (asc hoặc desc)',
            schema: { type: 'string', enum: ['asc', 'desc'], default: 'desc' },
          },
        ],
        responses: {
          200: jsonResponse('Danh sách người dùng và phân trang thành công', {
            success: true,
            data: [
              {
                id: '01a15822-43b8-78c3-a246-16bff78bc6e8',
                fullName: 'Nguyen Van Buyer',
                name: 'Nguyen Van Buyer',
                email: 'buyer.test@nexus-ecommerce.com',
                role: 'BUYER',
                status: 'ACTIVE',
                reputationScore: 98,
                reputation: 98,
                ordersCount: 0,
                orders: 0,
                createdAt: '2026-10-20T12:00:00.000Z',
                updatedAt: '2026-10-20T12:00:00.000Z',
              },
            ],
            pagination: {
              total: 1,
              page: 1,
              limit: 10,
              totalPages: 1,
            },
          }),
          401: unauthorized,
          403: forbidden,
        },
      },
    },
    '/api/v1/users/{id}': {
      get: {
        tags: ['Users & Profile'],
        summary: 'Xem thông tin người dùng theo UUID hoặc Email',
        description: `Cần quyền USER.VIEW.`,
        security: [{ BearerAuth: [] }],
        parameters: [
          {
            name: 'id',
            in: 'path',
            required: true,
            description: 'UUID hoặc Email của người dùng',
            schema: { type: 'string', example: 'buyer@gmail.com' },
          },
        ],
        responses: {
          200: jsonResponse('Thông tin người dùng', {
            success: true,
            data: {
              id: 'a0000000-0000-0000-0000-000000000003',
              email: 'buyer@gmail.com',
              role: 'BUYER',
            },
          }),
          401: unauthorized,
          403: forbidden,
          404: errorResponse('Không tìm thấy', 'User with identifier "x" was not found.'),
        },
      },
    },
    '/api/v1/users/{id}/role': {
      put: {
        tags: ['Users & Profile'],
        summary: 'Cập nhật vai trò (Role) cho tài khoản',
        description: `Cần quyền ROLE.UPDATE (ADMIN). Header: Content-Type: application/json. Sau khi đổi role, token cũ của user đó bị thu hồi.`,
        security: [{ BearerAuth: [] }],
        parameters: [
          {
            name: 'id',
            in: 'path',
            required: true,
            description: 'UUID của người dùng cần đổi vai trò',
            schema: { type: 'string', example: '01a15822-43b8-78c3-a246-16bff78bc6e8' },
          },
        ],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['role'],
                properties: {
                  role: {
                    type: 'string',
                    enum: ['BUYER', 'SELLER', 'ADMIN', 'SUPPORT_STAFF'],
                    example: 'SUPPORT_STAFF',
                  },
                },
              },
            },
          },
        },
        responses: {
          200: jsonResponse('Cập nhật vai trò thành công', {
            success: true,
            data: { id: 'a0000000-0000-0000-0000-000000000003', role: 'SELLER' },
          }),
          400: errorResponse('Vai trò không hợp lệ', 'Role must be BUYER, SELLER, or ADMIN.'),
          401: unauthorized,
          403: forbidden,
          404: errorResponse('Không tìm thấy user', 'User not found.'),
        },
      },
    },
    '/api/v1/users/{id}/status': {
      patch: {
        tags: ['Users & Profile'],
        summary: 'Khóa hoặc mở khóa tài khoản người dùng',

        description: `${PRIVATE} Cần quyền USER.UPDATE (SUPPORT_STAFF, ADMIN). Khóa tài khoản khi có dấu hiệu gian lận hoặc vi phạm quy định sàn (SRS 2.3, 2.7, 3.1.2). Khi bị SUSPENDED, toàn bộ phiên đăng nhập của người dùng sẽ bị thu hồi ngay lập tức.`,
        security: [{ BearerAuth: [] }],
        parameters: [
          {
            name: 'id',
            in: 'path',
            required: true,
            description: 'ID của người dùng cần khóa / mở khóa',
            schema: { type: 'string', example: '01a15822-43b8-78c3-a246-16bff78bc6e8' },
          },
        ],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['status', 'reason'],
                properties: {
                  status: {
                    type: 'string',
                    enum: ['ACTIVE', 'SUSPENDED'],
                    example: 'SUSPENDED',
                  },
                  reason: {
                    type: 'string',
                    example: 'Tài khoản có dấu hiệu thông đồng buff giá đấu giá ảo.',
                  },
                },
              },
            },
          },
        },
        responses: {
          200: jsonResponse('Cập nhật trạng thái thành công', {
            success: true,
            message: "Đã cập nhật trạng thái người dùng thành 'SUSPENDED'.",
            data: {
              id: '01a15822-43b8-78c3-a246-16bff78bc6e8',
              email: 'buyer.test@nexus-ecommerce.com',
              fullName: 'Nguyen Van Buyer',
              status: 'SUSPENDED',
              reason: 'Tài khoản có dấu hiệu thông đồng buff giá đấu giá ảo.',
              updatedAt: '2026-11-01T02:00:00.000Z',
            },
          }),
          400: errorResponse(
            'Dữ liệu không hợp lệ',
            'Trạng thái không hợp lệ hoặc thiếu lý do (reason).',
          ),
          401: unauthorized,
          403: forbidden,
          404: errorResponse(
            'Không tìm thấy người dùng',
            'Không tìm thấy người dùng với mã ID đã chỉ định.',
          ),
        },
      },
    },
  },
};

export const catalogSpec = {
  openapi: '3.0.0',
  info: {
    title: 'Nexus - Catalog Service (Sản phẩm)',
    version: '1.0.0',
    description: 'Dịch vụ quản lý Danh mục & Sản phẩm bán trên sàn Nexus.',
  },
  servers: [{ url: '/', description: 'API Gateway (Same Origin)' }],
  components: commonComponents,
  paths: {
    '/api/v1/categories': {
      get: {
        tags: ['Categories'],
        summary: 'Lấy danh sách danh mục',
        description: `${PUBLIC} Method: GET. Mặc định trả cây danh mục đang hoạt động tối đa 3 cấp; dùng tree=false để lấy danh sách phẳng.`,
        parameters: [
          {
            name: 'tree',
            in: 'query',
            required: false,
            description: 'Trả cây phân cấp khi true (mặc định), danh sách phẳng khi false.',
            schema: { type: 'boolean', default: true },
          },
        ],
        responses: {
          200: jsonResponse('Danh sách danh mục đang hoạt động', {
            success: true,
            data: [
              {
                id: '1',
                name: 'Thiết bị điện tử',
                slug: 'thiet-bi-dien-tu',
                parentId: null,
                level: 1,
                children: [
                  {
                    id: '10',
                    name: 'Điện thoại & Tablet',
                    slug: 'dien-thoai-tablet',
                    parentId: '1',
                    level: 2,
                    children: [
                      {
                        id: '100',
                        name: 'iPhone',
                        slug: 'dien-thoai-iphone',
                        parentId: '10',
                        level: 3,
                        children: [],
                      },
                    ],
                  },
                ],
              },
            ],
          }),
          400: errorResponse(
            'Tham số không hợp lệ',
            'Query parameter "tree" must be true or false.',
          ),
          500: errorResponse('Không thể tải danh mục', 'Unable to load categories.'),
        },
      },
    },

    '/api/v1/products/mine': {
      get: {
        tags: ['Products'],
        summary: 'Xem kho hàng (Seller / Admin)',
        description: `Method: GET. Bắt buộc đăng nhập tài khoản Seller. Trả về toàn bộ danh sách sản phẩm thuộc về chính người bán đó (bao gồm cả ACTIVE, DRAFT, ARCHIVED để quản lý kho).`,
        security: [{ BearerAuth: [] }],
        parameters: [
          {
            name: 'status',
            in: 'query',
            required: false,
            schema: { type: 'string', enum: ['ACTIVE', 'DRAFT', 'ARCHIVED', 'OUT_OF_STOCK'] },
            description: 'Lọc kho hàng theo trạng thái (tùy chọn)',
          },
        ],
        responses: {
          200: jsonResponse('Kho hàng của Seller', {
            success: true,
            total: 15,
            data: [
              {
                id: '15',
                sellerId: '01a15822-3fd0-7b39-ad01-f11da72d5b80',
                sellerName: 'Trần Thị Seller',
                title: 'Mô hình LEGO Icons NASA Apollo 11 Lunar Lander 10266',
                price: 3450000,
                stockQuantity: 10,
                status: 'ACTIVE',
                createdAt: '2026-10-24T18:00:00.000Z',
                updatedAt: '2026-10-24T18:00:00.000Z',
              },
            ],
          }),
          401: errorResponse(
            'Chưa xác thực',
            'Vui lòng đăng nhập tài khoản Seller để thực hiện thao tác này.',
          ),
          403: errorResponse(
            'Không có quyền',
            'Chỉ tài khoản vai trò SELLER hoặc ADMIN mới có quyền truy cập.',
          ),
        },
      },
    },
    '/api/v1/products': {
      get: {
        tags: ['Products'],
        summary: 'Danh sách sản phẩm (Khách hàng & Quản trị)',
        description: `${PUBLIC} Method: GET. Lấy danh sách sản phẩm có hỗ trợ phân trang và bộ lọc nâng cao. Khách hàng xem danh sách công khai (mặc định scope=buyer). Quản trị viên (ADMIN) có thể truyền query \`scope=admin\` (kèm header Authorization: Bearer <JWT>) để xem toàn bộ sản phẩm gồm cả DRAFT, ARCHIVED, OUT_OF_STOCK.`,
        parameters: [
          {
            name: 'scope',
            in: 'query',
            required: false,
            description:
              'Phạm vi truy vấn: "buyer" (công khai) hoặc "admin" (dành riêng cho Admin)',
            schema: { type: 'string', enum: ['buyer', 'admin'], default: 'buyer' },
          },
          {
            name: 'page',
            in: 'query',
            required: false,
            description: 'Số trang (bắt đầu từ 1, mặc định 1)',
            schema: { type: 'integer', default: 1, example: 1 },
          },
          {
            name: 'limit',
            in: 'query',
            required: false,
            description: 'Số lượng sản phẩm trên mỗi trang (1-100, mặc định 20)',
            schema: { type: 'integer', default: 20, example: 20 },
          },
          {
            name: 'sort',
            in: 'query',
            required: false,
            description: 'Tiêu chí sắp xếp',
            schema: {
              type: 'string',
              enum: ['newest', 'oldest', 'price_asc', 'price_desc'],
              default: 'newest',
            },
          },
          {
            name: 'categoryId',
            in: 'query',
            required: false,
            description: 'Lọc theo ID danh mục',
            schema: { type: 'string', example: '100' },
          },
          {
            name: 'condition',
            in: 'query',
            required: false,
            description: 'Tình trạng sản phẩm',
            schema: { type: 'string', enum: ['NEW', 'LIKE_NEW', 'USED', 'REFURBISHED'] },
          },
          {
            name: 'status',
            in: 'query',
            required: false,
            description: 'Trạng thái sản phẩm (chỉ hỗ trợ khi scope=admin)',
            schema: { type: 'string', enum: ['ACTIVE', 'DRAFT', 'ARCHIVED', 'OUT_OF_STOCK'] },
          },
          {
            name: 'saleType',
            in: 'query',
            required: false,
            description: 'Hình thức bán hàng',
            schema: { type: 'string', enum: ['DIRECT_SALE', 'AUCTION'] },
          },
          {
            name: 'minPrice',
            in: 'query',
            required: false,
            description: 'Giá tối thiểu (VND)',
            schema: { type: 'number', example: 1000000 },
          },
          {
            name: 'maxPrice',
            in: 'query',
            required: false,
            description: 'Giá tối đa (VND)',
            schema: { type: 'number', example: 50000000 },
          },
          {
            name: 'q',
            in: 'query',
            required: false,
            description: 'Từ khóa tìm kiếm tiêu đề/mô tả sản phẩm',
            schema: { type: 'string', example: 'iphone' },
          },
        ],
        responses: {
          200: jsonResponse('Danh sách sản phẩm', {
            success: true,
            data: [
              {
                id: '1',
                sellerId: 'a0000000-0000-0000-0000-000000000002',
                categoryId: '100',
                title: 'iPhone 15 Pro Max 256GB Titan Tự Nhiên',
                description: '...',
                price: 29990000,
                stockQuantity: 10,
                status: 'ACTIVE',
                images: ['https://...'],
                primaryImage: 'https://...',
                condition: 'NEW',
                slug: 'iphone-15-pro-max-256gb-titan-tu-nhien',
                allowAuction: false,
                attributes: {},
              },
            ],
          }),
        },
      },
      post: {
        tags: ['Products'],
        summary: 'Tạo sản phẩm mới (Seller / Admin)',
        description: `Tạo sản phẩm mới. Seller tạo cho chính mình; Admin có thể truyền thêm \`sellerId\` để tạo thay mặt cho Seller khác.`,
        security: [{ BearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['title', 'description', 'categoryId', 'price'],
                properties: {
                  sellerId: {
                    type: 'string',
                    description: 'Tùy chọn: Dành riêng cho ADMIN để tạo sản phẩm thay mặt Seller',
                    example: 'a0000000-0000-0000-0000-000000000002',
                  },
                  title: { type: 'string', example: 'iPhone 15 Pro Max 512GB Blue Titanium' },
                  description: {
                    type: 'string',
                    example: 'Điện thoại chính hãng VN/A nguyên seal bảo hành 12 tháng',
                  },
                  categoryId: { type: 'string', example: '100' },
                  price: { type: 'number', example: 34990000 },
                  stockQuantity: { type: 'integer', example: 15 },
                  condition: {
                    type: 'string',
                    enum: ['NEW', 'LIKE_NEW', 'USED', 'REFURBISHED'],
                    default: 'NEW',
                  },
                  allowAuction: { type: 'boolean', default: false },
                  images: {
                    type: 'array',
                    items: { type: 'string' },
                    example: ['https://images.unsplash.com/photo-1695048133142-1a20484d2569'],
                  },
                  attributes: {
                    type: 'object',
                    description: 'Các thuộc tính kỹ thuật chi tiết của sản phẩm (dạng key-value)',
                    example: {
                      'Màu sắc': 'Blue Titanium',
                      'Dung lượng': '512GB',
                      RAM: '8GB',
                      'Bảo hành': '12 tháng VN/A',
                    },
                  },
                },
              },
            },
          },
        },
        responses: {
          201: jsonResponse('Tạo sản phẩm thành công', {
            success: true,
            message: 'Tạo sản phẩm mới thành công!',
            data: {
              id: '16',
              slug: 'iphone-15-pro-max-512gb-blue-titanium-123456',
              title: 'iPhone 15 Pro Max 512GB Blue Titanium',
            },
          }),
          400: errorResponse('Dữ liệu không hợp lệ', 'Giá sản phẩm phải lớn hơn 0 VND.'),
          401: errorResponse(
            'Chưa xác thực',
            'Vui lòng đăng nhập tài khoản Seller để thực hiện thao tác này.',
          ),
          403: errorResponse(
            'Không có quyền',
            'Tài khoản với vai trò BUYER không có quyền đăng bán sản phẩm.',
          ),
        },
      },
    },
    '/api/v1/products/search': {
      get: {
        tags: ['Products'],
        summary: 'Tìm kiếm sản phẩm',
        description: `${PUBLIC} Method: GET. Query "q" là bắt buộc; các tham số khác tùy chọn. Tham số sai kiểu/âm trả 400.`,
        parameters: [
          {
            name: 'q',
            in: 'query',
            required: true,
            description: 'Từ khóa tìm kiếm',
            schema: { type: 'string', example: 'iphone' },
          },
          {
            name: 'categoryId',
            in: 'query',
            required: false,
            description: 'Lọc theo danh mục',
            schema: { type: 'string', example: '100' },
          },
          {
            name: 'minPrice',
            in: 'query',
            required: false,
            description: 'Giá tối thiểu (số >= 0)',
            schema: { type: 'number', example: 1000000 },
          },
          {
            name: 'maxPrice',
            in: 'query',
            required: false,
            description: 'Giá tối đa (số >= 0, không nhỏ hơn minPrice)',
            schema: { type: 'number', example: 50000000 },
          },
          {
            name: 'page',
            in: 'query',
            required: false,
            description: 'Trang (số nguyên >= 1, mặc định 1)',
            schema: { type: 'integer', example: 1 },
          },
          {
            name: 'limit',
            in: 'query',
            required: false,
            description: 'Số dòng mỗi trang (1-100, mặc định 20)',
            schema: { type: 'integer', example: 20 },
          },
        ],
        responses: {
          200: jsonResponse('Kết quả tìm kiếm', {
            success: true,
            data: [
              {
                id: '1',
                sellerId: 'a0000000-0000-0000-0000-000000000002',
                categoryId: '100',
                title: 'iPhone 15 Pro Max 256GB Titan Tự Nhiên',
                price: 29990000,
                stockQuantity: 10,
                status: 'ACTIVE',
              },
            ],
            meta: { page: 1, limit: 20, total: 1, totalPages: 1 },
          }),
          400: errorResponse('Tham số không hợp lệ', 'Query parameter "q" is required.'),
        },
      },
    },
    '/api/v1/products/{id}': {
      get: {
        tags: ['Products'],
        summary: 'Xem chi tiết sản phẩm theo ID hoặc Slug',
        description: `${PUBLIC} Method: GET.`,
        parameters: [
          {
            name: 'id',
            in: 'path',
            required: true,
            description:
              'Mã sản phẩm (ID như 1, 2, 3... hoặc Slug như iphone-15-pro-max-256gb-titan-tu-nhien)',
            schema: { type: 'string', example: '1' },
          },
        ],
        responses: {
          200: jsonResponse('Chi tiết sản phẩm', {
            success: true,
            data: {
              id: '1',
              sellerId: 'a0000000-0000-0000-0000-000000000002',
              categoryId: '100',
              title: 'iPhone 15 Pro Max 256GB Titan Tự Nhiên',
              price: 29990000,
              stockQuantity: 10,
              status: 'ACTIVE',
              images: ['https://...'],
            },
          }),
          404: errorResponse('Không tìm thấy sản phẩm', 'Product with ID "999999" was not found.'),
        },
      },
      put: {
        tags: ['Products'],
        summary: 'Cập nhật sản phẩm (Seller / Admin)',
        security: [{ BearerAuth: [] }],
        parameters: [
          {
            name: 'id',
            in: 'path',
            required: true,
            description: 'Mã ID của sản phẩm cần cập nhật (ví dụ: 17)',
            schema: { type: 'string', example: '17' },
          },
        ],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  title: {
                    type: 'string',
                    example: 'iPhone 15 Pro Max 512GB Blue Titanium (Đã giảm giá)',
                  },
                  description: {
                    type: 'string',
                    example: 'Bản chính hãng VN/A nguyên seal bảo hành 12 tháng tại Apple Store',
                  },
                  categoryId: { type: 'string', example: '100' },
                  price: { type: 'number', example: 32990000 },
                  stockQuantity: { type: 'integer', example: 20 },
                  condition: {
                    type: 'string',
                    enum: ['NEW', 'LIKE_NEW', 'USED', 'REFURBISHED'],
                    default: 'NEW',
                  },
                  status: {
                    type: 'string',
                    enum: ['ACTIVE', 'DRAFT', 'ARCHIVED', 'OUT_OF_STOCK'],
                    default: 'ACTIVE',
                  },
                  allowAuction: { type: 'boolean', default: false },
                  images: {
                    type: 'array',
                    items: { type: 'string' },
                    example: ['https://images.unsplash.com/photo-1695048133142-1a20484d2569'],
                  },
                  attributes: {
                    type: 'object',
                    example: {
                      'Màu sắc': 'Blue Titanium',
                      'Dung lượng': '512GB',
                      RAM: '8GB',
                    },
                  },
                },
              },
            },
          },
        },
        responses: {
          200: jsonResponse('Cập nhật thành công', {
            success: true,
            message: 'Cập nhật sản phẩm thành công!',
            data: {
              id: '17',
              title: 'iPhone 15 Pro Max 512GB Blue Titanium (Đã giảm giá)',
              price: 32990000,
              stockQuantity: 20,
              status: 'ACTIVE',
              updatedAt: '2026-10-25T01:20:00.000Z',
            },
          }),
          400: errorResponse('Dữ liệu không hợp lệ', 'Giá sản phẩm phải lớn hơn 0 VND.'),
          401: errorResponse('Chưa xác thực', 'Vui lòng đăng nhập để thực hiện thao tác này.'),
          403: errorResponse('Từ chối truy cập', 'Bạn không có quyền chỉnh sửa sản phẩm này.'),
          404: errorResponse('Không tìm thấy', 'Product with ID "999" was not found.'),
        },
      },
      delete: {
        tags: ['Products'],
        summary: 'Xóa sản phẩm (Seller / Admin)',
        security: [{ BearerAuth: [] }],
        parameters: [
          {
            name: 'id',
            in: 'path',
            required: true,
            description: 'Mã ID của sản phẩm cần xóa',
            schema: { type: 'string', example: '15' },
          },
        ],
        responses: {
          200: jsonResponse('Xóa thành công', {
            success: true,
            message: "Đã xóa thành công sản phẩm với mã ID '15'.",
          }),
          401: errorResponse('Chưa xác thực', 'Vui lòng đăng nhập để thực hiện thao tác này.'),
          403: errorResponse('Từ chối truy cập', 'Bạn không có quyền xóa sản phẩm của người khác.'),
          404: errorResponse('Không tìm thấy', 'Product with ID "999" was not found.'),
        },
      },
    },
    '/api/v1/products/{id}/recover': {
      post: {
        tags: ['Products'],
        summary: 'Khôi phục sản phẩm đã xóa mềm (Seller / Admin)',
        description: `Khôi phục sản phẩm đã bị xóa hoặc lưu trữ về trạng thái ACTIVE. Yêu cầu quyền SELLER (chính chủ sản phẩm) hoặc ADMIN.`,
        security: [{ BearerAuth: [] }],
        parameters: [
          {
            name: 'id',
            in: 'path',
            required: true,
            description: 'Mã ID của sản phẩm cần khôi phục',
            schema: { type: 'string', example: '15' },
          },
        ],
        responses: {
          200: jsonResponse('Khôi phục sản phẩm thành công', {
            success: true,
            message: "Đã khôi phục thành công sản phẩm với mã ID '15'.",
          }),
          401: unauthorized,
          403: forbidden,
          404: errorResponse('Không tìm thấy sản phẩm', 'Product with ID "15" was not found.'),
        },
      },
    },
    '/api/v1/products/{id}/deduct-stock': {
      post: {
        tags: ['Products'],
        summary: 'Trừ tồn kho khi thanh toán thành công (Internal / Commerce)',
        description:
          'Tự động trừ số lượng sản phẩm trong kho khi đơn hàng được thanh toán thành công từ Commerce Service.',
        parameters: [
          {
            name: 'id',
            in: 'path',
            required: true,
            description: 'Mã sản phẩm',
            schema: { type: 'string', example: '3' },
          },
        ],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['quantity'],
                properties: {
                  quantity: { type: 'integer', example: 1 },
                  orderId: { type: 'string', example: '019310c2-5501-7000-8000-000000008021' },
                  reason: { type: 'string', example: 'Order paid successfully' },
                },
              },
            },
          },
        },
        responses: {
          200: jsonResponse('Trừ kho thành công', {
            success: true,
            data: { id: '3', remainingStock: 4, status: 'ACTIVE' },
          }),
          400: errorResponse('Dữ liệu không hợp lệ', 'Số lượng trừ kho phải lớn hơn 0.'),
          404: errorResponse('Không tìm thấy sản phẩm', 'Không tìm thấy sản phẩm với mã: 3'),
          409: errorResponse('Tồn kho không đủ', 'Insufficient stock for product 3. Current: 0'),
        },
      },
    },
    '/api/v1/favorites': {
      get: {
        tags: ['Favorites'],
        summary: 'Lấy danh sách yêu thích của Buyer (Wishlist)',
        description:
          'Xem tất cả sản phẩm mà người mua hiện tại đã thả tim. Yêu cầu đăng nhập tài khoản BUYER.',
        security: [{ BearerAuth: [] }],
        responses: {
          200: jsonResponse('Danh sách sản phẩm yêu thích', {
            success: true,
            data: [
              {
                id: '3',
                title: 'Máy ảnh Leica Q3 Full-Frame Compact',
                price: 155000000,
                status: 'ACTIVE',
                sellerName: 'Trần Thị Seller',
              },
            ],
            total: 1,
          }),
          401: unauthorized,
        },
      },
    },
    '/api/v1/favorites/{productId}': {
      post: {
        tags: ['Favorites'],
        summary: 'Thêm / Bỏ yêu thích sản phẩm (Thả tim / Hủy tim)',
        description:
          'Chuyển đổi trạng thái yêu thích: nếu chưa thích thì thêm vào Wishlist, nếu đã thích rồi thì bấm lại sẽ bỏ thích.',
        security: [{ BearerAuth: [] }],
        parameters: [
          {
            name: 'productId',
            in: 'path',
            required: true,
            description: 'Mã sản phẩm cần thả tim / hủy tim',
            schema: { type: 'string', example: '3' },
          },
        ],
        responses: {
          200: jsonResponse('Cập nhật trạng thái yêu thích thành công', {
            success: true,
            data: {
              productId: '3',
              isFavorited: true,
              message: 'Đã thêm sản phẩm vào danh sách yêu thích thành công.',
            },
          }),
          401: unauthorized,
          404: errorResponse('Không tìm thấy sản phẩm', 'Không tìm thấy sản phẩm với mã: 3'),
        },
      },
    },
    '/api/v1/products/{id}/reviews': {
      get: {
        tags: ['Reviews'],
        summary: 'Xem danh sách đánh giá & số sao trung bình của sản phẩm',
        description:
          'Lấy toàn bộ bình luận, đánh giá sao của sản phẩm cùng điểm đánh giá trung bình (averageRating) để Frontend hiển thị.',
        parameters: [
          {
            name: 'id',
            in: 'path',
            required: true,
            description: 'Mã sản phẩm cần xem đánh giá',
            schema: { type: 'string', example: '3' },
          },
        ],
        responses: {
          200: jsonResponse('Danh sách đánh giá', {
            success: true,
            data: {
              productId: '3',
              totalReviews: 2,
              averageRating: 4.5,
              reviews: [
                {
                  id: '019310c2-5501-7000-8000-000000009999',
                  productId: '3',
                  userId: 'usr_buyer_1',
                  userName: 'Nguyễn Văn Buyer',
                  rating: 5,
                  comment: 'Chất lượng ảnh xuất sắc, đóng gói cẩn thận!',
                  createdAt: '2026-11-10T10:00:00.000Z',
                },
              ],
            },
          }),
          404: errorResponse('Không tìm thấy sản phẩm', 'Không tìm thấy sản phẩm với mã: 3'),
        },
      },
      post: {
        tags: ['Reviews'],
        summary: 'Gửi đánh giá sản phẩm (Người mua)',
        description:
          'Chấm điểm từ 1 đến 5 sao và để lại bình luận cho sản phẩm. Yêu cầu đăng nhập.',
        security: [{ BearerAuth: [] }],
        parameters: [
          {
            name: 'id',
            in: 'path',
            required: true,
            description: 'Mã sản phẩm được đánh giá',
            schema: { type: 'string', example: '3' },
          },
        ],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['rating'],
                properties: {
                  rating: { type: 'integer', minimum: 1, maximum: 5, example: 5 },
                  comment: {
                    type: 'string',
                    example: 'Sản phẩm dùng rất tốt, giao hàng nhanh chóng!',
                  },
                },
              },
            },
          },
        },
        responses: {
          201: jsonResponse('Gửi đánh giá thành công', {
            success: true,
            data: {
              id: '019310c2-5501-7000-8000-000000009999',
              productId: '3',
              userId: 'usr_buyer_1',
              userName: 'Nguyễn Văn Buyer',
              rating: 5,
              comment: 'Sản phẩm dùng rất tốt, giao hàng nhanh chóng!',
              createdAt: '2026-11-10T10:00:00.000Z',
            },
          }),
          400: errorResponse(
            'Dữ liệu không hợp lệ',
            'Điểm đánh giá phải là số nguyên từ 1 đến 5 sao.',
          ),
          401: unauthorized,
          404: errorResponse('Không tìm thấy sản phẩm', 'Không tìm thấy sản phẩm với mã: 3'),
        },
      },
    },
  },
};

export const auctionSpec = {
  openapi: '3.0.0',
  info: {
    title: 'Nexus - Auction Service (Đấu giá)',
    version: '1.0.0',
    description: 'Dịch vụ quản lý các Phiên đấu giá và Đặt giá thầu (Bidding).',
  },
  servers: [{ url: '/', description: 'API Gateway (Same Origin)' }],
  components: commonComponents,
  paths: {
    '/api/v1/auctions': {
      get: {
        tags: ['Auctions'],
        summary: 'Lấy danh sách các phiên đấu giá',
        description: `${PUBLIC} Method: GET. Hỗ trợ lọc theo trạng thái (status) hoặc người bán (sellerId).`,
        parameters: [
          {
            name: 'status',
            in: 'query',
            required: false,
            description:
              'Lọc theo trạng thái phiên (SCHEDULED, ACTIVE, EXTENDED, ENDED, CANCELLED)',
            schema: {
              type: 'string',
              enum: ['SCHEDULED', 'ACTIVE', 'EXTENDED', 'ENDED', 'CANCELLED'],
            },
          },
          {
            name: 'sellerId',
            in: 'query',
            required: false,
            description: 'Lọc các phiên của một người bán cụ thể',
            schema: { type: 'string', example: '01a15822-3fd0-7b39-ad01-f11da72d5b80' },
          },
          {
            name: 'q',
            in: 'query',
            required: false,
            description: 'Từ khóa tìm kiếm (mã phiên, mã sản phẩm, tiêu đề, mã seller)',
            schema: { type: 'string', example: 'iPhone' },
          },
        ],
        responses: {
          200: jsonResponse('Danh sách phiên đấu giá', {
            success: true,
            data: [
              {
                id: '1',
                productId: '1',
                sellerId: 'a0000000-0000-0000-0000-000000000002',
                title: 'Đấu giá iPhone 15 Pro Max 256GB Titan Tự Nhiên',
                startingPrice: 20000000,
                currentHighestBid: 25000000,
                highestBidderId: 'a0000000-0000-0000-0000-000000000003',
                bidIncrement: 500000,
                status: 'ACTIVE',
                startTime: '2026-11-02T08:00:00.000Z',
                endTime: '2026-11-05T08:00:00.000Z',
              },
            ],
          }),
        },
      },
      post: {
        tags: ['Auctions'],
        summary: 'Tạo phòng đấu giá mới (Seller / Admin)',
        description: 'Tạo phiên đấu giá mới cho sản phẩm. Yêu cầu quyền SELLER hoặc ADMIN.',
        security: [{ BearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['productId', 'startPrice', 'startTime', 'endTime'],
                properties: {
                  productId: {
                    type: 'string',
                    example: '1',
                    description: 'Mã ID của sản phẩm đấu giá',
                  },
                  title: {
                    type: 'string',
                    example: 'Đấu giá iPhone 15 Pro Max 256GB Titan Tự Nhiên',
                  },
                  startPrice: {
                    type: 'number',
                    example: 20000000,
                    description: 'Giá khởi điểm (VND)',
                  },
                  bidStep: {
                    type: 'number',
                    example: 500000,
                    description: 'Bước giá tối thiểu (mặc định 10.000)',
                  },
                  buyNowPrice: {
                    type: 'number',
                    example: 30000000,
                    description: 'Giá mua ngay (tùy chọn)',
                  },
                  startTime: {
                    type: 'string',
                    format: 'date-time',
                    example: '2026-11-02T10:00:00.000Z',
                  },
                  endTime: {
                    type: 'string',
                    format: 'date-time',
                    example: '2026-11-05T10:00:00.000Z',
                  },
                  antiSnipingExtensionSeconds: {
                    type: 'number',
                    example: 120,
                    description: 'Số giây tự động gia hạn khi có bid phút chót',
                  },
                  sellerId: {
                    type: 'string',
                    example: 'a0000000-0000-0000-0000-000000000002',
                    description: 'Admin có thể chỉ định người bán',
                  },
                },
              },
            },
          },
        },
        responses: {
          201: jsonResponse('Tạo phòng đấu giá thành công', {
            success: true,
            message: 'Tạo phòng đấu giá thành công.',
            data: {
              id: '1',
              productId: '1',
              sellerId: 'a0000000-0000-0000-0000-000000000002',
              title: 'Đấu giá iPhone 15 Pro Max 256GB Titan Tự Nhiên',
              startingPrice: 20000000,
              currentHighestBid: 20000000,
              bidIncrement: 500000,
              buyNowPrice: 30000000,
              status: 'SCHEDULED',
              startTime: '2026-11-02T10:00:00.000Z',
              endTime: '2026-11-05T10:00:00.000Z',
              createdAt: '2026-11-02T08:00:00.000Z',
            },
          }),
          400: errorResponse('Dữ liệu không hợp lệ', 'Giá khởi điểm (startPrice) phải lớn hơn 0.'),
          401: errorResponse('Chưa đăng nhập', 'Vui lòng đăng nhập để thực hiện thao tác này.'),
          403: errorResponse('Không có quyền', 'Cần quyền SELLER hoặc ADMIN.'),
        },
      },
    },
    '/api/v1/auctions/{id}/cancel': {
      post: {
        tags: ['Auctions'],
        summary: 'Hủy/Dừng khẩn cấp phiên đấu giá bất thường (Admin / Support Staff / Seller)',
        description:
          'Hủy hoặc dừng khẩn cấp phiên đấu giá bất thường (SRS 3.5, SCRUM-298). Admin và Support Staff có thể dừng khẩn cấp bất kỳ phiên nào (bắt buộc lý do). Seller chỉ có thể hủy phiên của chính mình.',
        security: [{ BearerAuth: [] }],
        parameters: [
          {
            name: 'id',
            in: 'path',
            required: true,
            description: 'Mã phòng đấu giá (Auction ID - UUIDv7)',
            schema: { type: 'string', example: '01932f01-0001-7000-8000-000000000001' },
          },
        ],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['reason'],
                properties: {
                  reason: {
                    type: 'string',
                    minLength: 1,
                    maxLength: 500,
                    example:
                      'Phát hiện hành vi gian lận thông thầu (Shill Bidding), dừng khẩn cấp để kiểm tra',
                  },
                },
              },
            },
          },
        },
        responses: {
          200: jsonResponse('Dừng khẩn cấp phiên đấu giá thành công', {
            success: true,
            message: 'Quản trị viên đã hủy/dừng khẩn cấp phiên đấu giá thành công.',
            data: {
              auctionId: '01932f01-0001-7000-8000-000000000001',
              status: 'CANCELLED',
              cancelReason:
                'Phát hiện hành vi gian lận thông thầu (Shill Bidding), dừng khẩn cấp để kiểm tra',
              cancelledAt: '2026-11-09T09:00:00.000Z',
            },
          }),
          400: errorResponse('Không hợp lệ', 'Lý do hủy/dừng khẩn cấp phiên đấu giá là bắt buộc.'),
          401: errorResponse('Chưa đăng nhập', 'Vui lòng đăng nhập để thực hiện thao tác này.'),
          403: errorResponse(
            'Không có quyền',
            'Chỉ người tạo phiên đấu giá hoặc Quản trị viên mới có quyền hủy.',
          ),
          404: errorResponse(
            'Không tìm thấy',
            'Auction with ID "01932f01-0001-7000-8000-000000000001" was not found.',
          ),
          409: errorResponse('Xung đột trạng thái', 'Không thể hủy phiên đấu giá đã kết thúc.'),
        },
      },
    },
    '/api/v1/auctions/summary': {
      get: {
        tags: ['Auctions'],
        summary: 'Thống kê số lượng phiên đấu giá theo trạng thái & kỳ',
        description: `${PUBLIC} Tổng hợp số phiên SCHEDULED, ACTIVE, EXTENDED, ENDED, CANCELLED và số phiên hoàn tất theo kỳ (dùng cho Admin/Seller Dashboard).`,
        parameters: [
          {
            name: 'sellerId',
            in: 'query',
            required: false,
            description: 'Lọc theo ID người bán (tùy chọn)',
            schema: { type: 'string' },
          },
          {
            name: 'from',
            in: 'query',
            required: false,
            description: 'Từ ngày (YYYY-MM-DD)',
            schema: { type: 'string', example: '2026-11-01' },
          },
          {
            name: 'to',
            in: 'query',
            required: false,
            description: 'Đến ngày (YYYY-MM-DD)',
            schema: { type: 'string', example: '2026-11-28' },
          },
          {
            name: 'granularity',
            in: 'query',
            required: false,
            schema: { type: 'string', enum: ['day', 'week', 'month'], example: 'day' },
          },
        ],
        responses: {
          200: jsonResponse('Thống kê đấu giá thành công', {
            success: true,
            data: {
              scheduled: 2,
              active: 5,
              extended: 1,
              ended: 10,
              cancelled: 1,
              total: 19,
              completedInRange: 6,
              completedByPeriod: { '2026-11-28': 2 },
            },
          }),
        },
      },
    },
    '/api/v1/auctions/{id}/emergency-stop': {
      post: {
        tags: ['Auctions'],
        summary: 'Dừng khẩn cấp phiên đấu giá (Chỉ dành cho ADMIN và SUPPORT_STAFF)',
        description:
          'Dừng khẩn cấp phiên đấu giá bất thường/gian lận. Chỉ dành riêng cho ADMIN hoặc SUPPORT_STAFF. Bắt buộc body { reason: string } từ 1 đến 500 ký tự. Tài khoản SELLER bị từ chối 403.',
        security: [{ BearerAuth: [] }],
        parameters: [
          {
            name: 'id',
            in: 'path',
            required: true,
            description: 'Mã phòng đấu giá (Auction ID - UUIDv7)',
            schema: { type: 'string', example: '01932f01-0001-7000-8000-000000000001' },
          },
        ],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['reason'],
                properties: {
                  reason: {
                    type: 'string',
                    minLength: 1,
                    maxLength: 500,
                    example: 'Khẩn cấp: Tranh chấp sở hữu sản phẩm',
                  },
                },
              },
            },
          },
        },
        responses: {
          200: jsonResponse('Dừng khẩn cấp phiên đấu giá thành công', {
            success: true,
            message: 'Quản trị viên đã hủy/dừng khẩn cấp phiên đấu giá thành công.',
            data: {
              auctionId: '01932f01-0001-7000-8000-000000000001',
              status: 'CANCELLED',
              cancelReason: 'Khẩn cấp: Tranh chấp sở hữu sản phẩm',
              cancelledBy: '01a15822-3be8-7505-a081-e0e45bd2e15e',
              cancelledAt: '2026-11-09T09:00:00.000Z',
            },
          }),
          400: errorResponse('Không hợp lệ', 'Lý do dừng khẩn cấp phiên đấu giá là bắt buộc.'),
          401: errorResponse('Chưa đăng nhập', 'Vui lòng đăng nhập để thực hiện thao tác này.'),
          403: errorResponse(
            'Không có quyền',
            "Tài khoản với vai trò 'SELLER' không có quyền dừng khẩn cấp phiên đấu giá. Chỉ ADMIN hoặc SUPPORT_STAFF mới có quyền thực hiện.",
          ),
          409: errorResponse('Xung đột trạng thái', 'Phiên đã kết thúc hoặc đã bị hủy.'),
          404: errorResponse(
            'Không tìm thấy',
            'Auction with ID "01932f01-0001-7000-8000-000000000001" was not found.',
          ),
        },
      },
    },
    '/api/v1/auctions/{id}': {
      get: {
        tags: ['Auctions'],
        summary: 'Xem chi tiết một phiên đấu giá',
        description: `${PUBLIC} Method: GET.`,
        parameters: [
          {
            name: 'id',
            in: 'path',
            required: true,
            description: 'Mã phòng đấu giá (Auction ID)',
            schema: { type: 'string', example: '1' },
          },
        ],
        responses: {
          200: jsonResponse('Chi tiết phòng đấu giá', {
            success: true,
            data: { id: '1', status: 'ACTIVE', currentHighestBid: 25000000 },
          }),
          404: errorResponse('Không tìm thấy', 'Auction with ID "999" was not found.'),
        },
      },
      put: {
        tags: ['Auctions'],
        summary: 'Chỉnh sửa phòng đấu giá (Seller / Admin)',
        description:
          'Chỉnh sửa thông tin phòng đấu giá khi phiên chưa bắt đầu (SCHEDULED). Yêu cầu quyền SELLER hoặc ADMIN.',
        security: [{ BearerAuth: [] }],
        parameters: [
          {
            name: 'id',
            in: 'path',
            required: true,
            description: 'Mã phòng đấu giá (Auction ID)',
            schema: { type: 'string', example: '1' },
          },
        ],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  title: {
                    type: 'string',
                    example: 'Đấu giá iPhone 15 Pro Max 256GB - Bản Titan Tự Nhiên',
                  },
                  bidIncrement: { type: 'number', example: 500000 },
                  buyNowPrice: { type: 'number', example: 32000000 },
                  startTime: { type: 'string', format: 'date-time' },
                  endTime: { type: 'string', format: 'date-time' },
                },
              },
            },
          },
        },
        responses: {
          200: jsonResponse('Cập nhật phòng đấu giá thành công', {
            success: true,
            message: 'Cập nhật phòng đấu giá thành công.',
            data: {
              id: '1',
              title: 'Đấu giá iPhone 15 Pro Max 256GB - Bản Titan Tự Nhiên',
              currentHighestBid: 20000000,
              bidIncrement: 500000,
              buyNowPrice: 32000000,
              status: 'SCHEDULED',
            },
          }),
          400: errorResponse(
            'Không hợp lệ',
            'Chỉ có thể chỉnh sửa phiên đấu giá khi chưa bắt đầu (SCHEDULED).',
          ),
          401: errorResponse('Chưa đăng nhập', 'Vui lòng đăng nhập để thực hiện thao tác này.'),
          404: errorResponse('Không tìm thấy', 'Auction with ID "1" was not found.'),
        },
      },
      delete: {
        tags: ['Auctions'],
        summary: 'Hủy phòng đấu giá (Seller / Admin)',
        description:
          'Hủy một phiên đấu giá. Yêu cầu quyền SELLER (chủ phiên) hoặc ADMIN. Không thể hủy phiên đã kết thúc (ENDED).',
        security: [{ BearerAuth: [] }],
        parameters: [
          {
            name: 'id',
            in: 'path',
            required: true,
            description: 'Mã phòng đấu giá (Auction ID)',
            schema: { type: 'string', example: '1' },
          },
        ],
        requestBody: {
          required: false,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  reason: { type: 'string', example: 'Sản phẩm lỗi hoặc không còn khả dụng' },
                },
              },
            },
          },
        },
        responses: {
          200: jsonResponse('Hủy phòng đấu giá thành công', {
            success: true,
            message: 'Hủy phiên đấu giá thành công.',
            data: {
              auctionId: '1',
              status: 'CANCELLED',
            },
          }),
          400: errorResponse('Không hợp lệ', 'Không thể hủy phiên đấu giá đã kết thúc.'),
          401: errorResponse('Chưa đăng nhập', 'Vui lòng đăng nhập để thực hiện thao tác này.'),
          403: errorResponse(
            'Không có quyền',
            'Chỉ người tạo phiên đấu giá hoặc Quản trị viên mới có quyền hủy.',
          ),
          404: errorResponse('Không tìm thấy', 'Auction with ID "1" was not found.'),
        },
      },
    },
    '/api/v1/auctions/{id}/buy-now': {
      post: {
        tags: ['Auctions'],
        summary: 'Mua thẳng phiên đấu giá (Buy It Now)',
        description:
          'Người mua mua đứt sản phẩm theo giá buyNowPrice được định sẵn, kết thúc phiên ngay lập tức và trở thành người chiến thắng.',
        security: [{ BearerAuth: [] }],
        parameters: [
          {
            name: 'id',
            in: 'path',
            required: true,
            description: 'Mã phòng đấu giá (Auction ID)',
            schema: { type: 'string', example: '1' },
          },
        ],
        responses: {
          200: jsonResponse('Mua thẳng thành công', {
            success: true,
            message: 'Mua ngay thành công! Bạn đã giành chiến thắng phiên đấu giá.',
            data: {
              auctionId: '1',
              winnerId: 'a0000000-0000-0000-0000-000000000003',
              purchasePrice: 32000000,
              status: 'ENDED',
            },
          }),
          400: errorResponse(
            'Không hợp lệ',
            'Phiên đấu giá không hỗ trợ tính năng mua ngay hoặc đã kết thúc.',
          ),
          401: errorResponse('Chưa đăng nhập', 'Vui lòng đăng nhập để thực hiện mua ngay.'),
          404: errorResponse('Không tìm thấy', 'Auction with ID "1" was not found.'),
        },
      },
    },
    '/api/v1/auctions/{id}/bids': {
      get: {
        tags: ['Auctions'],
        summary: 'Xem lịch sử các lượt đặt giá của phiên',
        description: `${PUBLIC} Method: GET. Lấy danh sách lịch sử trả giá của phòng đấu giá (mới nhất lên đầu).`,
        parameters: [
          {
            name: 'id',
            in: 'path',
            required: true,
            description: 'Mã phòng đấu giá (Auction ID)',
            schema: { type: 'string', example: '1' },
          },
        ],
        responses: {
          200: jsonResponse('Lịch sử đặt giá', {
            success: true,
            data: [
              {
                id: '1',
                auctionId: '1',
                bidderId: 'a0000000-0000-0000-0000-000000000003',
                bidAmount: 25000000,
                bidTime: '2026-11-02T08:30:00.000Z',
                isWinning: true,
              },
            ],
          }),
          404: errorResponse('Không tìm thấy', 'Auction with ID "1" was not found.'),
        },
      },
      post: {
        tags: ['Auctions'],
        summary: 'Trả giá / Đặt giá thầu (Place Bid)',
        description:
          'Gửi lượt trả giá mới vào phiên đấu giá. Tự động kích hoạt Anti-sniping nếu đặt giá ở phút chót.',
        security: [{ BearerAuth: [] }],
        parameters: [
          {
            name: 'id',
            in: 'path',
            required: true,
            description: 'Mã phòng đấu giá (Auction ID)',
            schema: { type: 'string', example: '1' },
          },
        ],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['bidAmount'],
                properties: {
                  bidAmount: {
                    type: 'number',
                    example: 25500000,
                    description: 'Số tiền đặt giá (VND)',
                  },
                  bidderId: {
                    type: 'string',
                    example: 'a0000000-0000-0000-0000-000000000003',
                    description: 'Tùy chọn nếu đã có Bearer token',
                  },
                },
              },
            },
          },
        },
        responses: {
          200: jsonResponse('Đặt giá thành công', {
            success: true,
            message: 'Đặt giá thành công!',
            data: {
              auctionId: '1',
              bidderId: 'a0000000-0000-0000-0000-000000000003',
              currentHighestBid: 25500000,
              status: 'ACTIVE',
              isExtended: false,
            },
          }),
          400: errorResponse(
            'Không hợp lệ',
            'Mức giá đặt tối thiểu hợp lệ phải là 25.500.000 VND.',
          ),
          401: errorResponse('Chưa đăng nhập', 'Vui lòng đăng nhập để tham gia trả giá.'),
          404: errorResponse('Không tìm thấy', 'Auction with ID "1" was not found.'),
        },
      },
    },
    '/api/v1/auctions/{id}/checkout': {
      post: {
        tags: ['Auction Settlement'],
        summary: 'Chốt đơn người thắng đấu giá & Sinh link VietQR PayOS',
        description:
          'Dành riêng cho người chiến thắng (highestBidderId) của phiên đã kết thúc (ENDED) chốt đơn và nhận link thanh toán PayOS.',
        security: [{ BearerAuth: [] }],
        parameters: [
          {
            name: 'id',
            in: 'path',
            required: true,
            description: 'Mã phòng đấu giá đã kết thúc',
            schema: { type: 'string', example: '1' },
          },
        ],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['shippingAddress'],
                properties: {
                  shippingAddress: {
                    type: 'object',
                    required: ['fullName', 'phone', 'province', 'addressLine', 'country'],
                    properties: {
                      fullName: { type: 'string', example: 'Lê Văn Thắng' },
                      phone: { type: 'string', example: '0988776655' },
                      province: { type: 'string', example: 'Hồ Chí Minh' },
                      district: { type: 'string', example: 'Quận 1' },
                      ward: { type: 'string', example: 'Bến Nghé' },
                      addressLine: { type: 'string', example: 'Số 1 Lê Duẩn' },
                      country: { type: 'string', example: 'Vietnam' },
                    },
                  },
                },
              },
            },
          },
        },
        responses: {
          200: jsonResponse('Tạo đơn thanh toán đấu giá thành công', {
            success: true,
            message: 'Tạo đơn hàng thành công! Vui lòng quét mã VietQR PayOS để thanh toán.',
            data: {
              orderId: '019310c2-5501-7000-8000-000000008021',
              orderCode: 123456,
              totalAmount: 25000000,
              payment: {
                paymentLinkId: 'plink_abc123',
                checkoutUrl: 'https://pay.payos.vn/web/123456',
                status: 'PENDING',
              },
            },
          }),
          400: errorResponse('Lỗi nghiệp vụ', 'Phiên đấu giá chưa kết thúc.'),
          401: unauthorized,
          403: forbidden,
          404: errorResponse('Không tìm thấy phiên', 'Auction with ID "1" was not found.'),
        },
      },
    },
    '/api/v1/auctions/{id}/settle': {
      post: {
        tags: ['Auction Settlement'],
        summary: 'Chốt phiên đấu giá & Bắn Event sang RabbitMQ (TASK-AUC-01)',
        description:
          'Chốt kết quả phiên đấu giá khi có người thắng. Lưu bản ghi vào bảng auction_settlements với hạn thanh toán 48h và phát domain event auction.settled.won sang RabbitMQ.',
        parameters: [
          {
            name: 'id',
            in: 'path',
            required: true,
            description: 'Mã phòng đấu giá cần chốt',
            schema: { type: 'string', example: '01932f01-0102-7000-8000-000000000002' },
          },
        ],
        responses: {
          200: jsonResponse('Chốt phiên đấu giá thành công', {
            success: true,
            message:
              'Chốt phiên đấu giá thành công! Đã gửi thông tin đơn hàng tới hệ thống thanh toán.',
            data: {
              auctionId: '01932f01-0102-7000-8000-000000000002',
              winnerId: 'usr_buyer_123',
              sellerId: 'usr_seller_456',
              productId: 'prod_101',
              finalPrice: 25000000,
              paymentDeadline: '2026-11-25T16:00:00.000Z',
              status: 'PENDING_PAYMENT',
              settledAt: '2026-11-23T16:00:00.000Z',
            },
          }),
          400: errorResponse(
            'Lỗi nghiệp vụ',
            'Không thể chốt phiên đấu giá do chưa có lượt đặt giá hợp lệ.',
          ),
          404: errorResponse('Không tìm thấy phiên', 'Auction with ID "1" was not found.'),
        },
      },
    },
  },
};

export const commerceSpec = {
  openapi: '3.0.0',
  info: {
    title: 'Nexus - Commerce Service (Đơn hàng & Support)',
    version: '1.0.0',
    description:
      'Dịch vụ quản lý Giỏ hàng, Đặt hàng (Checkout), Hóa đơn & Xử lý khiếu nại (Support Staff).',
  },
  servers: [{ url: '/', description: 'API Gateway (Same Origin)' }],
  components: commonComponents,
  paths: {
    '/api/v1/orders/admin/dashboard-summary': {
      get: {
        tags: ['Admin / Dashboard & Reports'],
        summary: 'Chỉ số tổng hợp thực cho Dashboard Admin (/admin)',
        description: `${PRIVATE} Quyền: ADMIN. Tổng hợp số đơn chờ xử lý, đơn chờ hoàn tiền, số đơn và doanh thu trong ngày và trong tháng hiện tại. Đồng thời gọi liên service (user-service, auction-service, fulfillment-service) với timeout 2s và fallback an toàn null khi service ngoài tắt.`,
        security: [{ BearerAuth: [] }],
        responses: {
          200: jsonResponse('Lấy chỉ số Dashboard thành công', {
            success: true,
            data: {
              orders: {
                pendingProcessing: 12,
                refundPending: 2,
                todayCount: 18,
                todayRevenue: 48500000,
                monthRevenue: 312900000,
                totalOrders: 120,
                totalNetRevenue: 980000000,
                cancelRefundRate: 4.17,
              },
              sellerApplicationsPending: 3,
              auctions: { scheduled: 4, active: 6, extended: 1, ended: 10 },
              openDisputes: 2,
              slaSummary: {
                averageHandlingTimeMinutes: 24,
                nearOverdueCount: 2,
              },
              generatedAt: '2026-11-24T12:00:00.000Z',
            },
          }),
          401: unauthorized,
          403: forbidden,
        },
      },
    },
    '/api/v1/orders/admin/reports': {
      get: {
        tags: ['Admin / Dashboard & Reports'],
        summary: 'Dữ liệu KPI & bảng đối soát theo kỳ (/admin/reports)',
        description: `${PRIVATE} Quyền: ADMIN. Thống kê KPI tổng hợp và bảng đối soát đơn hàng gom nhóm theo kỳ (ngày, tuần, tháng). Khoảng thời gian mặc định 30 ngày gần nhất, tối đa 365 ngày.`,
        security: [{ BearerAuth: [] }],
        parameters: [
          {
            name: 'from',
            in: 'query',
            required: false,
            description: 'Từ ngày (định dạng YYYY-MM-DD, mặc định 30 ngày trước)',
            schema: { type: 'string', example: '2026-11-01' },
          },
          {
            name: 'to',
            in: 'query',
            required: false,
            description: 'Đến ngày (định dạng YYYY-MM-DD, mặc định hôm nay)',
            schema: { type: 'string', example: '2026-11-24' },
          },
          {
            name: 'granularity',
            in: 'query',
            required: false,
            description: 'Đơn vị gom nhóm dữ liệu (day | week | month, mặc định day)',
            schema: { type: 'string', enum: ['day', 'week', 'month'], example: 'day' },
          },
        ],
        responses: {
          200: jsonResponse('Lấy báo cáo thành công', {
            success: true,
            data: {
              from: '2026-11-01',
              to: '2026-11-24',
              granularity: 'day',
              summary: {
                netRevenue: 152400000,
                grossRevenue: 164900000,
                refundedAmount: 12500000,
                totalOrders: 84,
                completedOrders: 71,
                cancelledOrders: 4,
                refundedOrders: 2,
                cancelRefundRate: 7.14,
                completedAuctions: 14,
              },
              growth: {
                previousFrom: '2026-10-08',
                previousTo: '2026-10-31',
                previousNetRevenue: 120000000,
                previousTotalOrders: 70,
                previousCancelRefundRate: 8.5,
                revenueGrowthPercent: 27,
                ordersGrowthPercent: 20,
              },
              statusBreakdown: [
                { status: 'DELIVERED', count: 50, totalAmount: 110000000 },
                { status: 'PAID', count: 21, totalAmount: 42400000 },
                { status: 'CANCELLED', count: 4, totalAmount: 8000000 },
                { status: 'REFUNDED', count: 2, totalAmount: 12500000 },
              ],
              rows: [
                {
                  period: '2026-11-24',
                  orders: 12,
                  completedOrders: 10,
                  cancelledOrRefunded: 1,
                  revenue: 24500000,
                  refundedAmount: 1200000,
                  netRevenue: 23300000,
                  cancelRefundRate: 8.33,
                  completedAuctions: 3,
                },
              ],
            },
          }),
          400: errorResponse(
            'Khoảng thời gian không hợp lệ',
            'Khoảng thời gian không hợp lệ (from phải nhỏ hơn hoặc bằng to).',
          ),
          401: unauthorized,
          403: forbidden,
        },
      },
    },
    '/api/v1/orders/admin/reports/export': {
      get: {
        tags: ['Admin / Dashboard & Reports'],
        summary: 'Xuất báo cáo đối soát CSV UTF-8 BOM (/admin/reports)',
        description: `${PRIVATE} Quyền: ADMIN. Tải về file CSV có gắn UTF-8 BOM (\\uFEFF) giúp Excel trên Windows mở trực tiếp tiếng Việt không lỗi font. Tên tệp dạng nexus-report-YYYY-MM-DD_YYYY-MM-DD.csv.`,
        security: [{ BearerAuth: [] }],
        parameters: [
          {
            name: 'from',
            in: 'query',
            required: false,
            description: 'Từ ngày (YYYY-MM-DD)',
            schema: { type: 'string', example: '2026-11-01' },
          },
          {
            name: 'to',
            in: 'query',
            required: false,
            description: 'Đến ngày (YYYY-MM-DD)',
            schema: { type: 'string', example: '2026-11-24' },
          },
          {
            name: 'granularity',
            in: 'query',
            required: false,
            description: 'Gom nhóm (day | week | month)',
            schema: { type: 'string', enum: ['day', 'week', 'month'], example: 'day' },
          },
          {
            name: 'format',
            in: 'query',
            required: false,
            description: 'Định dạng xuất (csv)',
            schema: { type: 'string', example: 'csv' },
          },
        ],
        responses: {
          200: {
            description: 'Tải về tệp CSV UTF-8 thành công',
            content: { 'text/csv': { schema: { type: 'string' } } },
          },
          400: errorResponse('Lỗi tham số', 'Khoảng thời gian thống kê tối đa là 365 ngày.'),
          401: unauthorized,
          403: forbidden,
        },
      },
    },
    '/api/v1/orders/seller/dashboard-summary': {
      get: {
        tags: ['Seller / Analytics Dashboard'],
        summary: 'Chỉ số tổng hợp thực cho Dashboard Người bán (/seller)',
        description: `${PRIVATE} Quyền: SELLER (tự động khóa theo user.sub chống IDOR) hoặc ADMIN (có thể truyền ?sellerId=).`,
        security: [{ BearerAuth: [] }],
        parameters: [
          {
            name: 'sellerId',
            in: 'query',
            required: false,
            description: 'Chỉ áp dụng khi ADMIN tra cứu hộ seller cụ thể',
            schema: { type: 'string' },
          },
        ],
        responses: {
          200: jsonResponse('Chỉ số Dashboard Seller thành công', {
            success: true,
            data: {
              sellerId: 'a0000000-0000-0000-0000-000000000002',
              orders: {
                pendingProcessing: 3,
                refundPending: 0,
                todayCount: 4,
                todayRevenue: 12500000,
                monthRevenue: 89400000,
                totalOrders: 28,
                totalNetRevenue: 215000000,
                cancelRefundRate: 3.57,
              },
              auctions: { scheduled: 1, active: 2, extended: 0, ended: 4 },
              generatedAt: '2026-11-28T15:00:00.000Z',
            },
          }),
          401: unauthorized,
          403: forbidden,
        },
      },
    },
    '/api/v1/orders/seller/analytics': {
      get: {
        tags: ['Seller / Analytics Dashboard'],
        summary: 'Dữ liệu biểu đồ doanh thu, tăng trưởng & tỷ lệ hoàn đơn của Seller',
        description: `${PRIVATE} Quyền: SELLER (bắt buộc chỉ trả dữ liệu của chính seller đang đăng nhập) hoặc ADMIN. Tổng hợp dữ liệu qua Prisma ORM (groupBy / findMany) trên bảng commerce_orders.`,
        security: [{ BearerAuth: [] }],
        parameters: [
          {
            name: 'from',
            in: 'query',
            required: false,
            schema: { type: 'string', example: '2026-11-01' },
          },
          {
            name: 'to',
            in: 'query',
            required: false,
            schema: { type: 'string', example: '2026-11-28' },
          },
          {
            name: 'granularity',
            in: 'query',
            required: false,
            schema: { type: 'string', enum: ['day', 'week', 'month'], example: 'day' },
          },
        ],
        responses: {
          200: jsonResponse('Lấy dữ liệu biểu đồ Seller thành công', {
            success: true,
            data: {
              from: '2026-11-01',
              to: '2026-11-28',
              granularity: 'day',
              sellerId: 'a0000000-0000-0000-0000-000000000002',
              summary: {
                netRevenue: 89400000,
                grossRevenue: 92000000,
                refundedAmount: 2600000,
                totalOrders: 20,
                completedOrders: 16,
                cancelledOrders: 1,
                refundedOrders: 1,
                cancelRefundRate: 10,
                completedAuctions: 4,
              },
              growth: {
                previousFrom: '2026-10-04',
                previousTo: '2026-10-31',
                previousNetRevenue: 70000000,
                previousTotalOrders: 15,
                previousCancelRefundRate: 13.33,
                revenueGrowthPercent: 27.71,
                ordersGrowthPercent: 33.33,
              },
              statusBreakdown: [
                { status: 'DELIVERED', count: 16, totalAmount: 78000000 },
                { status: 'PAID', count: 2, totalAmount: 14000000 },
                { status: 'REFUNDED', count: 1, totalAmount: 2600000 },
                { status: 'CANCELLED', count: 1, totalAmount: 3000000 },
              ],
              rows: [
                {
                  period: '2026-11-28',
                  orders: 3,
                  completedOrders: 2,
                  cancelledOrRefunded: 0,
                  revenue: 12500000,
                  refundedAmount: 0,
                  netRevenue: 12500000,
                  cancelRefundRate: 0,
                  completedAuctions: 1,
                },
              ],
            },
          }),
          400: errorResponse(
            'Khoảng thời gian không hợp lệ',
            'Khoảng thời gian không hợp lệ (from phải nhỏ hơn hoặc bằng to).',
          ),
          401: unauthorized,
          403: forbidden,
        },
      },
    },
    '/api/v1/checkout/admin/promotions': {
      get: {
        tags: ['Admin / Promotions & Vouchers'],
        summary: 'Danh sách chiến dịch & mã giảm giá (/admin/promotions)',
        description: `${PRIVATE} Quyền: ADMIN. Lọc theo từ khóa q (mã, tên), trạng thái status (ALL, ACTIVE, PAUSED, SCHEDULED, EXPIRED) và phân trang. Tự động tính toán displayStatus dựa trên thời gian thực.`,
        security: [{ BearerAuth: [] }],
        parameters: [
          {
            name: 'q',
            in: 'query',
            required: false,
            description: 'Tìm kiếm theo mã code hoặc tên khuyến mãi',
            schema: { type: 'string', example: 'NEXUS' },
          },
          {
            name: 'status',
            in: 'query',
            required: false,
            description: 'Bộ lọc trạng thái (ALL | ACTIVE | PAUSED | SCHEDULED | EXPIRED)',
            schema: {
              type: 'string',
              enum: ['ALL', 'ACTIVE', 'PAUSED', 'SCHEDULED', 'EXPIRED'],
              example: 'ALL',
            },
          },
          {
            name: 'page',
            in: 'query',
            required: false,
            schema: { type: 'integer', example: 1 },
          },
          {
            name: 'limit',
            in: 'query',
            required: false,
            schema: { type: 'integer', example: 20 },
          },
        ],
        responses: {
          200: jsonResponse('Lấy danh sách mã giảm giá thành công', {
            success: true,
            data: [
              {
                id: '01934000-0001-7000-8000-000000000001',
                code: 'NEXUS50K',
                name: 'Ưu đãi đơn tháng 11',
                description: 'Giảm trực tiếp 50.000đ cho đơn từ 500.000đ',
                discountType: 'FIXED',
                discountValue: 50000,
                maxDiscountAmount: 50000,
                minOrderAmount: 500000,
                usageLimit: 500,
                usedCount: 12,
                perUserLimit: 1,
                scope: 'ALL_USERS',
                categoryIds: [],
                startsAt: '2026-11-01T00:00:00.000Z',
                endsAt: '2026-12-31T23:59:59.000Z',
                status: 'ACTIVE',
                displayStatus: 'ACTIVE',
                createdBy: 'admin-id',
                updatedBy: 'admin-id',
              },
            ],
            pagination: { page: 1, limit: 20, total: 1, totalPages: 1 },
          }),
          401: unauthorized,
          403: forbidden,
        },
      },
      post: {
        tags: ['Admin / Promotions & Vouchers'],
        summary: 'Tạo mã giảm giá mới (đồng bộ B14 Buyer)',
        description: `${PRIVATE} Quyền: ADMIN. Tạo chiến dịch voucher mới. Validate: mã code regex /^[A-Z0-9_-]{3,32}$/ lưu UPPERCASE; nếu PERCENT thì 1-90% và bắt buộc maxDiscountAmount > 0; endsAt > startsAt; usageLimit >= 1; perUserLimit >= 1; minOrderAmount >= 0.`,
        security: [{ BearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['code', 'name', 'discountType', 'discountValue', 'startsAt', 'endsAt'],
                properties: {
                  code: { type: 'string', example: 'NEXUS50K' },
                  name: { type: 'string', example: 'Ưu đãi đơn tháng 11' },
                  description: {
                    type: 'string',
                    example: 'Giảm trực tiếp 50.000đ cho đơn từ 500.000đ',
                  },
                  discountType: { type: 'string', enum: ['FIXED', 'PERCENT'], example: 'FIXED' },
                  discountValue: { type: 'number', example: 50000 },
                  maxDiscountAmount: { type: 'number', example: 50000 },
                  minOrderAmount: { type: 'number', example: 500000 },
                  usageLimit: { type: 'integer', example: 500 },
                  perUserLimit: { type: 'integer', example: 1 },
                  scope: {
                    type: 'string',
                    enum: ['ALL_USERS', 'NEW_BUYERS', 'CATEGORY'],
                    example: 'ALL_USERS',
                  },
                  categoryIds: { type: 'array', items: { type: 'string' }, example: [] },
                  startsAt: { type: 'string', example: '2026-11-24T00:00:00.000Z' },
                  endsAt: { type: 'string', example: '2026-12-31T23:59:59.000Z' },
                },
              },
            },
          },
        },
        responses: {
          201: jsonResponse('Tạo mã giảm giá thành công', {
            success: true,
            data: { id: 'uuid-v7', code: 'NEXUS50K', name: 'Ưu đãi đơn tháng 11' },
          }),
          400: errorResponse('Dữ liệu không hợp lệ', 'Mã khuyến mãi không hợp lệ.'),
          401: unauthorized,
          403: forbidden,
          409: errorResponse('Trùng mã code', 'Mã khuyến mãi NEXUS50K đã tồn tại trong hệ thống.'),
        },
      },
    },
    '/api/v1/checkout/admin/promotions/{id}': {
      put: {
        tags: ['Admin / Promotions & Vouchers'],
        summary: 'Sửa cấu hình/hạn mức/thời gian mã giảm giá',
        description: `${PRIVATE} Quyền: ADMIN. Cập nhật thông tin voucher. Ràng buộc: không được đổi code nếu mã đã phát sinh lượt dùng (usedCount > 0); không được giảm usageLimit thấp hơn usedCount.`,
        security: [{ BearerAuth: [] }],
        parameters: [
          {
            name: 'id',
            in: 'path',
            required: true,
            schema: { type: 'string', example: '01934000-0001-7000-8000-000000000001' },
          },
        ],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  code: { type: 'string', example: 'NEXUS50K' },
                  name: { type: 'string', example: 'Ưu đãi đơn tháng 11 (Cập nhật)' },
                  description: { type: 'string', example: 'Mô tả chi tiết' },
                  discountType: { type: 'string', enum: ['FIXED', 'PERCENT'], example: 'FIXED' },
                  discountValue: { type: 'number', example: 50000 },
                  maxDiscountAmount: { type: 'number', example: 50000 },
                  minOrderAmount: { type: 'number', example: 500000 },
                  usageLimit: { type: 'integer', example: 600 },
                  perUserLimit: { type: 'integer', example: 2 },
                  scope: { type: 'string', example: 'ALL_USERS' },
                  categoryIds: { type: 'array', items: { type: 'string' }, example: [] },
                  startsAt: { type: 'string', example: '2026-11-24T00:00:00.000Z' },
                  endsAt: { type: 'string', example: '2026-12-31T23:59:59.000Z' },
                },
              },
            },
          },
        },
        responses: {
          200: jsonResponse('Cập nhật mã thành công', {
            success: true,
            data: { id: 'uuid', name: 'Đã cập nhật' },
          }),
          400: errorResponse(
            'Hạn mức không hợp lệ',
            'Không thể hạ hạn mức tổng thấp hơn số lượt đã sử dụng thực tế.',
          ),
          401: unauthorized,
          403: forbidden,
          404: errorResponse('Không tìm thấy', 'Không tìm thấy mã khuyến mãi.'),
          409: errorResponse(
            'Mã bị khóa',
            'Mã khuyến mãi đã có đơn hàng sử dụng, không được phép thay đổi ký tự mã code.',
          ),
        },
      },
      delete: {
        tags: ['Admin / Promotions & Vouchers'],
        summary: 'Xóa mã giảm giá chưa từng phát sinh lượt dùng',
        description: `${PRIVATE} Quyền: ADMIN. Chỉ cho phép xóa khi usedCount === 0. Nếu đã có đơn áp dụng mã sẽ trả 409 PROMOTION_ALREADY_USED và hướng dẫn chuyển sang PAUSED.`,
        security: [{ BearerAuth: [] }],
        parameters: [
          {
            name: 'id',
            in: 'path',
            required: true,
            schema: { type: 'string', example: '01934000-0001-7000-8000-000000000001' },
          },
        ],
        responses: {
          200: jsonResponse('Xóa thành công', {
            success: true,
            message: 'Đã xóa mã khuyến mãi thành công.',
          }),
          401: unauthorized,
          403: forbidden,
          404: errorResponse('Không tìm thấy', 'Không tìm thấy mã khuyến mãi.'),
          409: errorResponse(
            'Mã đã dùng',
            'Mã khuyến mãi đã có đơn hàng sử dụng trong lịch sử giao dịch, không thể xóa để bảo toàn dữ liệu kế toán. Bạn có thể chuyển trạng thái sang Tạm dừng (PAUSED).',
          ),
        },
      },
    },
    '/api/v1/checkout/admin/promotions/{id}/status': {
      patch: {
        tags: ['Admin / Promotions & Vouchers'],
        summary: 'Bật / Tạm dừng mã giảm giá có ghi lý do',
        description: `${PRIVATE} Quyền: ADMIN. Chuyển trạng thái giữa ACTIVE và PAUSED kèm theo lý do tạm dừng/kích hoạt.`,
        security: [{ BearerAuth: [] }],
        parameters: [
          {
            name: 'id',
            in: 'path',
            required: true,
            schema: { type: 'string', example: '01934000-0001-7000-8000-000000000001' },
          },
        ],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['status'],
                properties: {
                  status: { type: 'string', enum: ['ACTIVE', 'PAUSED'], example: 'PAUSED' },
                  reason: { type: 'string', example: 'Tạm dừng do điều chỉnh ngân sách marketing' },
                },
              },
            },
          },
        },
        responses: {
          200: jsonResponse('Cập nhật trạng thái thành công', {
            success: true,
            data: { id: 'uuid', status: 'PAUSED' },
          }),
          400: errorResponse(
            'Trạng thái không hợp lệ',
            "Trạng thái cập nhật chỉ chấp nhận 'ACTIVE' hoặc 'PAUSED'.",
          ),
          401: unauthorized,
          403: forbidden,
          404: errorResponse('Không tìm thấy', 'Không tìm thấy mã khuyến mãi.'),
        },
      },
    },
    '/api/v1/checkout/admin/promotions/{id}/usages': {
      get: {
        tags: ['Admin / Promotions & Vouchers'],
        summary: 'Tra cứu lịch sử lượt áp dụng của một mã giảm giá',
        description: `${PRIVATE} Quyền: ADMIN. Lấy danh sách các đơn hàng và người dùng đã áp dụng mã này kèm số tiền đã giảm và thời gian sử dụng. Hỗ trợ phân trang page, limit.`,
        security: [{ BearerAuth: [] }],
        parameters: [
          {
            name: 'id',
            in: 'path',
            required: true,
            schema: { type: 'string', example: '01934000-0001-7000-8000-000000000001' },
          },
          {
            name: 'page',
            in: 'query',
            required: false,
            schema: { type: 'integer', example: 1 },
          },
          {
            name: 'limit',
            in: 'query',
            required: false,
            schema: { type: 'integer', example: 20 },
          },
        ],
        responses: {
          200: jsonResponse('Lấy lịch sử sử dụng thành công', {
            success: true,
            data: [
              {
                id: '1',
                orderId: 'ORD-20261124-001',
                userId: '01a15822-43b8-78c3-a246-16bff78bc6e8',
                discountAmount: 50000,
                usedAt: '2026-11-24T10:15:30.000Z',
              },
            ],
            pagination: { page: 1, limit: 20, total: 1, totalPages: 1 },
          }),
          401: unauthorized,
          403: forbidden,
          404: errorResponse('Không tìm thấy', 'Không tìm thấy mã khuyến mãi.'),
        },
      },
    },
    '/api/v1/orders': {
      get: {
        tags: ['Support Staff / Tra cứu đơn hàng'],
        summary: 'Tra cứu danh sách đơn hàng (Search, Filter & Pagination)',
        description: `Yêu cầu quyền ORDER.LIST (SUPPORT_STAFF hoặc ADMIN). Hỗ trợ tìm kiếm theo từ khóa mã đơn, email, người mua, người bán.`,
        security: [{ BearerAuth: [] }],
        parameters: [
          {
            name: 'q',
            in: 'query',
            required: false,
            description:
              'Từ khóa tìm kiếm (mã đơn, tên/email khách hàng, tên gian hàng, mã sản phẩm)',
            schema: { type: 'string', example: 'NX-ORD-8021' },
          },
          {
            name: 'sellerId',
            in: 'query',
            required: false,
            description: 'Lọc đơn hàng theo từng Seller (SCRUM-298)',
            schema: { type: 'string', example: '01a15822-3fd0-7b39-ad01-f11da72d5b80' },
          },
          {
            name: 'buyerId',
            in: 'query',
            required: false,
            description: 'Lọc đơn hàng theo người mua (Buyer)',
            schema: { type: 'string', example: '01a15822-43b8-78c3-a246-16bff78bc6e8' },
          },
          {
            name: 'status',
            in: 'query',
            required: false,
            description:
              'Lọc trạng thái (PENDING, PAID, PROCESSING, SHIPPED, DELIVERED, CANCELLED, REFUNDED)',
            schema: { type: 'string', example: 'PENDING' },
          },
          {
            name: 'page',
            in: 'query',
            required: false,
            description: 'Số trang (mặc định: 1)',
            schema: { type: 'integer', example: 1 },
          },
          {
            name: 'limit',
            in: 'query',
            required: false,
            description: 'Số bản ghi trên trang (mặc định: 10)',
            schema: { type: 'integer', example: 10 },
          },
        ],
        responses: {
          200: jsonResponse('Danh sách đơn hàng', {
            success: true,
            data: [
              {
                id: 'NX-ORD-8021',
                buyer: 'Minh Anh',
                email: 'minhanh@example.com',
                seller: 'Nexus Audio',
                product: 'Tai nghe không dây Nexus Air',
                total: 1290000,
                status: 'Chờ xử lý',
                statusCode: 'PENDING',
                date: '18/10/2026',
                tracking: 'GHN8829103VN',
              },
            ],
            pagination: { total: 4, page: 1, limit: 10, totalPages: 1 },
          }),
          401: unauthorized,
          403: forbidden,
        },
      },
    },
    '/api/v1/checkout/promotions': {
      get: {
        tags: ['Buyer / Giỏ hàng & Khuyến mãi & Vận chuyển'],
        summary: 'Danh sách mã khuyến mãi đang có hiệu lực (SRS B14)',
        description: `${PRIVATE} Lấy danh sách các voucher/khuyến mãi hợp lệ, còn số lượng và trong thời gian hiệu lực từ database.`,
        security: [{ BearerAuth: [] }],
        responses: {
          200: jsonResponse('Danh sách khuyến mãi', {
            success: true,
            data: [
              {
                id: '1',
                code: 'WELCOME10',
                name: 'Giảm 10% cho khách hàng mới',
                discountType: 'PERCENTAGE',
                discountValue: 10,
                maxDiscountAmount: 50000,
                minOrderAmount: 100000,
                validUntil: '2026-12-31T23:59:59.000Z',
              },
            ],
          }),
          401: unauthorized,
        },
      },
    },
    '/api/v1/checkout/promotions/validate': {
      post: {
        tags: ['Buyer / Giỏ hàng & Khuyến mãi & Vận chuyển'],
        summary: 'Thẩm định & Tính giảm giá mã khuyến mãi (SRS B14)',
        description: `${PRIVATE} Kiểm tra mã voucher có hợp lệ, còn lượt dùng và thỏa mãn giá trị đơn hàng tối thiểu không.`,
        security: [{ BearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['code'],
                properties: {
                  code: { type: 'string', example: 'WELCOME10' },
                  subtotal: { type: 'number', example: 500000 },
                },
              },
            },
          },
        },
        responses: {
          200: jsonResponse('Kết quả kiểm tra mã', {
            success: true,
            data: {
              valid: true,
              code: 'WELCOME10',
              discountType: 'PERCENTAGE',
              discountAmount: 50000,
              finalTotal: 450000,
              message: 'Áp dụng mã giảm giá thành công',
            },
          }),
          400: errorResponse(
            'Mã không hợp lệ',
            'Mã khuyến mãi không hợp lệ hoặc đã hết lượt sử dụng.',
          ),
          401: unauthorized,
        },
      },
    },
    '/api/v1/checkout/quote': {
      post: {
        tags: ['Buyer / Giỏ hàng & Khuyến mãi & Vận chuyển'],
        summary: 'Báo giá đơn hàng & Tùy chọn vận chuyển đa đơn vị (SRS B06/B08/B14)',
        description: `${PRIVATE} Tính tổng tiền hàng, gợi ý các nhà vận chuyển (GHN, GHTK, Viettel Post) kèm cước phí và áp dụng mã giảm giá nếu có.`,
        security: [{ BearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['items', 'shippingAddress'],
                properties: {
                  items: {
                    type: 'array',
                    items: {
                      type: 'object',
                      properties: {
                        productId: { type: 'string', example: '1' },
                        quantity: { type: 'integer', example: 2 },
                      },
                    },
                  },
                  shippingAddress: {
                    type: 'object',
                    properties: {
                      fullName: { type: 'string', example: 'Nguyễn Văn A' },
                      phone: { type: 'string', example: '0901234567' },
                      province: { type: 'string', example: 'Hồ Chí Minh' },
                      district: { type: 'string', example: 'Quận 9' },
                      ward: { type: 'string', example: 'Hiệp Phú' },
                      addressLine: { type: 'string', example: '123 Lê Văn Việt' },
                    },
                  },
                  shippingOptionId: { type: 'string', example: 'GHN_STANDARD' },
                  promotionCode: { type: 'string', example: 'WELCOME10' },
                },
              },
            },
          },
        },
        responses: {
          200: jsonResponse('Báo giá chi tiết', {
            success: true,
            data: {
              subtotal: 500000,
              shippingFee: 25000,
              discountAmount: 50000,
              finalAmount: 475000,
              shippingOptions: [
                {
                  optionId: 'GHN_STANDARD',
                  carrier: 'GHN',
                  carrierName: 'Giao Hàng Nhanh',
                  serviceName: 'Tiêu chuẩn',
                  fee: 25000,
                  etaText: 'Dự kiến 2–3 ngày',
                  recommended: true,
                },
                {
                  optionId: 'GHTK_FAST',
                  carrier: 'GHTK',
                  carrierName: 'Giao Hàng Tiết Kiệm',
                  serviceName: 'Giao nhanh',
                  fee: 38000,
                  etaText: 'Dự kiến 1–2 ngày',
                },
                {
                  optionId: 'VIETTEL_SAVING',
                  carrier: 'VIETTEL_POST',
                  carrierName: 'Viettel Post',
                  serviceName: 'Tiết kiệm',
                  fee: 20000,
                  etaText: 'Dự kiến 3–4 ngày',
                },
              ],
            },
          }),
          401: unauthorized,
        },
      },
    },
    '/api/v1/cart': {
      get: {
        tags: ['Buyer / Giỏ hàng & Khuyến mãi & Vận chuyển'],
        summary: 'Xem chi tiết giỏ hàng kèm trạng thái realtime (SRS B05)',
        description: `${PRIVATE} Trả về danh sách sản phẩm trong giỏ kèm trạng thái tồn kho realtime (AVAILABLE, OUT_OF_STOCK, PRICE_CHANGED, INSUFFICIENT_STOCK).`,
        security: [{ BearerAuth: [] }],
        responses: {
          200: jsonResponse('Chi tiết giỏ hàng', {
            success: true,
            data: {
              id: '1',
              items: [
                {
                  id: '10',
                  productId: '1',
                  productName: 'Tai nghe Bluetooth Nexus Air',
                  quantity: 2,
                  price: 250000,
                  stockQuantity: 50,
                  itemStatus: 'AVAILABLE',
                },
              ],
              totalItems: 2,
              totalAmount: 500000,
              hasUnavailableItems: false,
            },
          }),
          401: unauthorized,
        },
      },
    },
    '/api/v1/cart/items': {
      post: {
        tags: ['Buyer / Giỏ hàng & Khuyến mãi & Vận chuyển'],
        summary: 'Thêm sản phẩm vào giỏ hàng (SRS B05)',
        description: `${PRIVATE} Kiểm tra tồn kho ngay khi thêm vào giỏ. Báo lỗi nếu sản phẩm hết hàng hoặc số lượng vượt quá tồn kho.`,
        security: [{ BearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['productId', 'quantity'],
                properties: {
                  productId: { type: 'string', example: '1' },
                  quantity: { type: 'integer', example: 1 },
                },
              },
            },
          },
        },
        responses: {
          200: jsonResponse('Thêm vào giỏ thành công', {
            success: true,
            message: 'Đã thêm sản phẩm vào giỏ hàng.',
          }),
          400: errorResponse(
            'Lỗi tồn kho',
            'Số lượng yêu cầu vượt quá số lượng còn lại trong kho.',
          ),
          401: unauthorized,
        },
      },
    },
    '/api/v1/cart/validate': {
      post: {
        tags: ['Buyer / Giỏ hàng & Khuyến mãi & Vận chuyển'],
        summary: 'Kiểm tra giỏ hàng trước khi Checkout (SRS B05)',
        description: `${PRIVATE} Kiểm tra toàn diện giỏ hàng: phát hiện sản phẩm hết hàng, thay đổi giá, hoặc không đủ số lượng để cảnh báo người dùng.`,
        security: [{ BearerAuth: [] }],
        responses: {
          200: jsonResponse('Kết quả kiểm tra giỏ hàng', {
            success: true,
            data: {
              allAvailable: true,
              warnings: [],
              validItemsCount: 1,
            },
          }),
          401: unauthorized,
        },
      },
    },
    '/api/v1/orders/checkout': {
      post: {
        tags: ['Orders & Checkout'],
        summary: 'Tạo đơn hàng & Thanh toán (Checkout)',
        description: `Header: Content-Type: application/json. LƯU Ý: hiện tại Commerce Service hỗ trợ đặt hàng.`,
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  items: {
                    type: 'array',
                    items: {
                      type: 'object',
                      properties: {
                        productId: { type: 'string', example: '1' },
                        quantity: { type: 'number', example: 2 },
                      },
                    },
                  },
                  shippingAddress: { type: 'string', example: 'Khu Công Nghệ Cao, TP.HCM' },
                },
              },
            },
          },
        },
        responses: {
          201: jsonResponse('Tạo đơn hàng thành công', {
            success: true,
            message: 'Checkout intent created',
            data: {
              orderId: 'NX-ORD-8021',
              items: [{ productId: '1', quantity: 2 }],
              shippingAddress: 'Khu Công Nghệ Cao, TP.HCM',
              clientSecret: 'pi_test_secret_123',
            },
          }),
        },
      },
    },
    '/api/v1/orders/{id}': {
      get: {
        tags: ['Support Staff / Tra cứu đơn hàng'],
        summary: 'Chi tiết hồ sơ đơn hàng & diễn biến lịch sử (Timeline)',
        description: `Yêu cầu token hợp lệ (SUPPORT_STAFF, ADMIN, hoặc chủ sở hữu đơn hàng).`,
        security: [{ BearerAuth: [] }],
        parameters: [
          {
            name: 'id',
            in: 'path',
            required: true,
            description: 'Mã đơn hàng (Order ID)',
            schema: { type: 'string', example: 'NX-ORD-8021' },
          },
        ],
        responses: {
          200: jsonResponse('Thông tin hồ sơ chi tiết đơn hàng', {
            success: true,
            data: {
              id: 'NX-ORD-8021',
              buyer: 'Minh Anh',
              email: 'minhanh@example.com',
              seller: 'Nexus Audio',
              product: 'Tai nghe không dây Nexus Air',
              total: 1290000,
              status: 'Chờ xử lý',
              statusCode: 'PENDING',
              date: '18/10/2026',
              tracking: 'GHN8829103VN',
              items: [
                {
                  productId: 'prod_audio_01',
                  name: 'Tai nghe không dây Nexus Air',
                  quantity: 1,
                  price: 1290000,
                  total: 1290000,
                },
              ],
              timeline: [
                { title: 'Đơn hàng được tạo', status: 'done', timestamp: '18/10/2026 · 09:12' },
                {
                  title: 'Đã xác nhận thanh toán',
                  status: 'done',
                  timestamp: '18/10/2026 · 09:14',
                },
                {
                  title: 'Chờ người bán xử lý',
                  status: 'current',
                  timestamp: '18/10/2026 · 14:30',
                },
                { title: 'Giao hàng hoàn tất', status: 'pending' },
              ],
            },
          }),
          401: unauthorized,
          403: forbidden,
          404: errorResponse(
            'Không tìm thấy đơn hàng',
            'Order with ID "NX-ORD-8021" was not found.',
          ),
        },
      },
    },
    '/api/v1/orders/{id}/cancel': {
      post: {
        tags: ['Support Staff / Thao tác xử lý'],
        summary: 'Hủy đơn hàng trong trường hợp khiếu nại hoặc tranh chấp',
        description: `Yêu cầu quyền ORDER.CANCEL (SUPPORT_STAFF hoặc ADMIN).`,
        security: [{ BearerAuth: [] }],
        parameters: [
          {
            name: 'id',
            in: 'path',
            required: true,
            description: 'Mã đơn hàng cần hủy',
            schema: { type: 'string', example: 'NX-ORD-8021' },
          },
        ],
        requestBody: {
          required: false,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  reason: { type: 'string', example: 'Khách hàng yêu cầu hủy qua hotline' },
                },
              },
            },
          },
        },
        responses: {
          200: jsonResponse('Hủy đơn hàng thành công', {
            success: true,
            message: 'Đơn hàng NX-ORD-8021 đã được hủy thành công bởi nhân viên hỗ trợ.',
            data: { id: 'NX-ORD-8021', status: 'CANCELLED' },
          }),
          401: unauthorized,
          403: forbidden,
          404: errorResponse(
            'Không tìm thấy đơn hàng',
            'Order with ID "NX-ORD-8021" was not found.',
          ),
        },
      },
    },
    '/api/v1/orders/{id}/refund': {
      post: {
        tags: ['Support Staff / Thao tác xử lý'],
        summary: 'Hoàn tiền cho khách hàng khi tranh chấp được duyệt',
        description: `Yêu cầu quyền ORDER.REFUND (SUPPORT_STAFF hoặc ADMIN).`,
        security: [{ BearerAuth: [] }],
        parameters: [
          {
            name: 'id',
            in: 'path',
            required: true,
            description: 'Mã đơn hàng cần hoàn tiền',
            schema: { type: 'string', example: 'NX-ORD-8021' },
          },
        ],
        requestBody: {
          required: false,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  reason: { type: 'string', example: 'Sản phẩm lỗi không đúng mô tả - CS-4021' },
                },
              },
            },
          },
        },
        responses: {
          200: jsonResponse('Hoàn tiền thành công', {
            success: true,
            message: 'Đã hoàn tiền thành công cho đơn hàng NX-ORD-8021.',
            data: { id: 'NX-ORD-8021', status: 'REFUNDED' },
          }),
          401: unauthorized,
          403: forbidden,
          404: errorResponse(
            'Không tìm thấy đơn hàng',
            'Order with ID "NX-ORD-8021" was not found.',
          ),
        },
      },
    },
    '/api/v1/orders/{id}/refund/cancel': {
      post: {
        tags: ['Support Staff / Thao tác xử lý'],
        summary: 'Từ chối / Hủy yêu cầu hoàn tiền cho đơn hàng',

        description: `${PRIVATE} Yêu cầu quyền ORDER.REFUND (SUPPORT_STAFF hoặc ADMIN). Chuyển trạng thái khiếu nại về REFUND_REJECTED / REFUND_CANCELLED, khôi phục đơn hàng về trạng thái trước đó và ghi nhận lý do vào audit timeline (SRS 2.3, 3.1.2).`,
        security: [{ BearerAuth: [] }],
        parameters: [
          {
            name: 'id',
            in: 'path',
            required: true,
            description: 'Mã đơn hàng cần từ chối hoàn tiền',
            schema: { type: 'string', example: 'NX-ORD-8021' },
          },
        ],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['reason'],
                properties: {
                  reason: {
                    type: 'string',
                    example: 'Sản phẩm đã qua sử dụng quá 30 ngày, từ chối hoàn tiền.',
                  },
                },
              },
            },
          },
        },
        responses: {
          200: jsonResponse('Từ chối hoàn tiền thành công', {
            success: true,
            message: 'Đã từ chối yêu cầu hoàn tiền thành công.',
            data: { id: 'NX-ORD-8021', status: 'DELIVERED' },
          }),
          400: errorResponse(
            'Thiếu thông tin',
            'Lý do từ chối hoàn tiền (reason) không được để trống.',
          ),
          401: unauthorized,
          403: forbidden,
          404: errorResponse(
            'Không tìm thấy đơn hàng',
            'Order with ID "NX-ORD-8021" was not found.',
          ),
        },
      },
    },

    '/api/v1/orders/{id}/dispatch': {
      post: {
        tags: ['Orders & Checkout'],
        summary: 'Xác nhận đóng gói & bàn giao vận chuyển (Seller)',
        description:
          'Người bán xác nhận đã đóng gói hàng vật lý và bàn giao cho ĐVVC 3PL (GHN/GHTK). Đơn hàng chuyển sang trạng thái SHIPPED và sinh mã vận đơn trackingCode. Bảo mật chống IDOR.',
        security: [{ BearerAuth: [] }],
        parameters: [
          {
            name: 'id',
            in: 'path',
            required: true,
            description: 'Mã đơn hàng (Order ID hoặc Order Code)',
            schema: { type: 'string', example: 'NX-ORD-8021' },
          },
        ],
        requestBody: {
          required: false,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  carrierCode: { type: 'string', example: 'GHN' },
                  trackingCode: { type: 'string', example: 'GHN88392101VN' },
                },
              },
            },
          },
        },
        responses: {
          200: jsonResponse('Bàn giao vận chuyển thành công', {
            success: true,
            message: 'Đơn hàng đã được bàn giao vận chuyển thành công.',
            data: { id: 'NX-ORD-8021', status: 'SHIPPED', trackingCode: 'GHN88392101VN' },
          }),
          400: errorResponse('Lỗi bàn giao', 'Không thể bàn giao đơn hàng ở trạng thái này.'),
          401: unauthorized,
          403: forbidden,
          404: errorResponse('Không tìm thấy đơn hàng', 'Order was not found.'),
        },
      },
    },
    '/api/v1/orders/{id}/refund/request': {
      post: {
        tags: ['Orders & Checkout'],
        summary: 'Người mua gửi yêu cầu Trả hàng / Hoàn tiền (Buyer)',
        description:
          'Khách hàng gửi yêu cầu hoàn tiền khi sản phẩm lỗi, vỡ hỏng hoặc sai mô tả. Chuyển trạng thái đơn sang REFUND_REQUESTED để bộ phận Support xử lý khiếu nại.',
        security: [{ BearerAuth: [] }],
        parameters: [
          {
            name: 'id',
            in: 'path',
            required: true,
            description: 'Mã đơn hàng',
            schema: { type: 'string', example: 'NX-ORD-8021' },
          },
        ],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['reason'],
                properties: {
                  reason: {
                    type: 'string',
                    example: 'Sản phẩm lỗi vỡ màn hình trong quá trình vận chuyển.',
                  },
                  evidenceUrls: {
                    type: 'array',
                    items: { type: 'string' },
                    example: ['https://example.com/photos/damage1.jpg'],
                  },
                },
              },
            },
          },
        },
        responses: {
          200: jsonResponse('Gửi yêu cầu hoàn tiền thành công', {
            success: true,
            message: 'Yêu cầu trả hàng / hoàn tiền đã được gửi tới bộ phận hỗ trợ.',
            data: { id: 'NX-ORD-8021', status: 'REFUND_REQUESTED' },
          }),
          400: errorResponse('Thiếu thông tin', 'Lý do yêu cầu hoàn tiền là bắt buộc.'),
          401: unauthorized,
          403: forbidden,
          404: errorResponse('Không tìm thấy đơn hàng', 'Order was not found.'),
        },
      },
    },

    '/api/v1/orders/{id}/refund/execute': {
      post: {
        tags: ['Support Staff / Thao tác xử lý'],
        summary: 'Thực hiện hoàn tiền tự động qua cổng thanh toán PayOS',
        description: `${PRIVATE} Dành cho SUPPORT_STAFF và ADMIN. Kích hoạt giao dịch hoàn tiền tự động về tài khoản ngân hàng của Buyer theo đúng số tiền khiếu nại được phê duyệt.`,
        security: [{ BearerAuth: [] }],
        parameters: [
          {
            name: 'id',
            in: 'path',
            required: true,
            description: 'Mã đơn hàng hoặc UUID',
            schema: { type: 'string', example: 'NX-ORD-8021' },
          },
        ],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['amount'],
                properties: {
                  amount: { type: 'number', example: 1290000 },
                  reason: {
                    type: 'string',
                    example: 'Hoàn tiền khiếu nại sản phẩm lỗi theo phán quyết trọng tài.',
                  },
                },
              },
            },
          },
        },
        responses: {
          200: jsonResponse('Hoàn tiền thành công', {
            success: true,
            message: 'Đã hoàn tiền thành công qua cổng thanh toán PayOS.',
            data: {
              id: 'NX-ORD-8021',
              status: 'REFUNDED',
              refundTransactionId: 'ref_payos_8021_demo',
              refundAmount: 1290000,
            },
          }),
          400: errorResponse('Dữ liệu không hợp lệ', 'Không thể hoàn tiền cho đơn hàng.'),
          401: unauthorized,
          403: forbidden,
          404: errorResponse('Không tìm thấy đơn hàng', 'Order was not found.'),
        },
      },
    },

    '/api/v1/orders/{id}/refund/status': {
      get: {
        tags: ['Support Staff / Thao tác xử lý'],
        summary: 'Kiểm tra trạng thái đối soát hoàn tiền PayOS',
        description: `${PRIVATE} Dành cho SUPPORT_STAFF và ADMIN. Truy vấn trạng thái đối soát hoàn tiền từ cổng thanh toán PayOS.`,
        security: [{ BearerAuth: [] }],
        parameters: [
          {
            name: 'id',
            in: 'path',
            required: true,
            description: 'Mã đơn hàng hoặc UUID',
            schema: { type: 'string', example: 'NX-ORD-8021' },
          },
        ],
        responses: {
          200: jsonResponse('Lấy trạng thái hoàn tiền thành công', {
            success: true,
            data: {
              orderId: 'NX-ORD-8021',
              status: 'REFUNDED',
              refundStatus: 'SUCCESS',
              refundTransactionId: 'ref_payos_8021_demo',
              refundAmount: 1290000,
            },
          }),
          401: unauthorized,
          403: forbidden,
          404: errorResponse('Không tìm thấy đơn hàng', 'Order was not found.'),
        },
      },
    },
  },
};

export const fulfillmentSpec = {
  openapi: '3.0.0',
  info: {
    title: 'Nexus - Fulfillment & Shipping Service (Vận chuyển & Support)',
    version: '1.0.0',
    description:
      'Dịch vụ Quản lý vận chuyển, Tra cứu mã vận đơn các hãng (GHN, GHTK, Viettel Post) & Bảng tin ca trực Support Staff.',
  },
  servers: [{ url: 'http://localhost:4000', description: 'API Gateway (Cổng 4000)' }],
  components: {
    securitySchemes: {
      BearerAuth: {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
        description: 'Nhập JWT token của SUPPORT_STAFF hoặc ADMIN',
      },
    },
  },
  paths: {
    '/api/v1/fulfillments/shipments': {
      get: {
        tags: ['Support Staff / Tra cứu vận đơn'],
        summary: 'Tra cứu danh sách vận đơn (Search & Filter theo Hãng, Mã, Người nhận)',
        description: `Yêu cầu quyền SHIPPING.VIEW_SHIPMENT (SUPPORT_STAFF hoặc ADMIN).`,
        security: [{ BearerAuth: [] }],
        parameters: [
          {
            name: 'query',
            in: 'query',
            required: false,
            description: 'Từ khóa tìm kiếm (mã vận đơn, mã đơn, người nhận, hãng)',
            schema: { type: 'string', example: 'GHN8829103VN' },
          },
          {
            name: 'carrier',
            in: 'query',
            required: false,
            description: 'Lọc hãng vận chuyển (GHN, GHTK, VNPOST, VIETTEL_POST)',
            schema: { type: 'string', example: 'GHN' },
          },
          {
            name: 'status',
            in: 'query',
            required: false,
            description: 'Lọc trạng thái vận đơn',
            schema: { type: 'string', example: 'IN_TRANSIT' },
          },
        ],
        responses: {
          200: jsonResponse('Danh sách vận đơn', {
            success: true,
            data: [
              {
                code: 'GHN8829103VN',
                order: 'NX-ORD-8021',
                carrier: 'GHN',
                recipient: 'Minh Anh',
                status: 'Đang lấy hàng',
                statusCode: 'PICKED',
                updated: '18/10/2026 · 14:30',
                city: 'TP. Hồ Chí Minh',
              },
            ],
            pagination: { total: 3, page: 1, limit: 10, totalPages: 1 },
          }),
          401: unauthorized,
          403: forbidden,
        },
      },
    },
    '/api/v1/fulfillments/shipments/{id}': {
      get: {
        tags: ['Support Staff / Tra cứu vận đơn'],
        summary: 'Chi tiết vận đơn theo ID hoặc Mã vận đơn (Tracking Code)',
        description: `Hỗ trợ tra cứu nhanh bằng cả id hệ thống hoặc mã vận đơn (VD: GHN8829103VN).`,
        security: [{ BearerAuth: [] }],
        parameters: [
          {
            name: 'id',
            in: 'path',
            required: true,
            description: 'Mã vận đơn hoặc Shipment ID',
            schema: { type: 'string', example: 'GHN8829103VN' },
          },
        ],
        responses: {
          200: jsonResponse('Chi tiết hành trình vận chuyển', {
            success: true,
            data: {
              code: 'GHN8829103VN',
              order: 'NX-ORD-8021',
              carrier: 'GHN',
              recipient: 'Minh Anh',
              city: 'TP. Hồ Chí Minh',
              status: 'Đang lấy hàng',
              statusCode: 'PICKED',
              updated: '18/10/2026 · 14:30',
              currentLocation: 'TP. Hồ Chí Minh · Trung tâm phân loại Tân Bình',
              timeline: [
                { title: 'Đã tạo vận đơn', status: 'done', timestamp: '18/10/2026 · 09:12' },
                { title: 'Đã lấy hàng', status: 'done', timestamp: '18/10/2026 · 14:30' },
                { title: 'Đang giao', status: 'current', timestamp: '18/10/2026 · 14:30' },
                { title: 'Đã giao', status: 'pending' },
              ],
            },
          }),
          401: unauthorized,
          403: forbidden,
          404: errorResponse('Không tìm thấy vận đơn', 'Shipment "GHN8829103VN" was not found.'),
        },
      },
    },
    '/api/v1/fulfillments/shipments/{id}/status': {
      patch: {
        tags: ['Support Staff / Thao tác xử lý'],
        summary: 'Cập nhật trạng thái và vị trí hành trình vận đơn',
        description: `Yêu cầu quyền SHIPPING.UPDATE_STATUS (SUPPORT_STAFF, ADMIN, hoặc CARRIER_AGENT).`,
        security: [{ BearerAuth: [] }],
        parameters: [
          {
            name: 'id',
            in: 'path',
            required: true,
            description: 'Mã vận đơn hoặc Shipment ID',
            schema: { type: 'string', example: 'GHN8829103VN' },
          },
        ],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['status'],
                properties: {
                  status: { type: 'string', example: 'OUT_FOR_DELIVERY' },
                  location: { type: 'string', example: 'Bưu cục Quận 1 · Đang phát cho khách' },
                  note: { type: 'string', example: 'Bưu tá liên hệ trước khi phát hàng' },
                },
              },
            },
          },
        },
        responses: {
          200: jsonResponse('Cập nhật trạng thái thành công', {
            success: true,
            message: 'Cập nhật trạng thái vận đơn thành công.',
            data: {
              code: 'GHN8829103VN',
              status: 'Đang phát hàng',
              statusCode: 'OUT_FOR_DELIVERY',
              currentLocation: 'Bưu cục Quận 1 · Đang phát cho khách',
            },
          }),
          401: unauthorized,
          403: forbidden,
          404: errorResponse('Không tìm thấy vận đơn', 'Shipment "GHN8829103VN" was not found.'),
        },
      },
    },
    '/api/v1/fulfillments/shipments/{id}/override': {
      patch: {
        tags: ['Support Staff / Thao tác xử lý'],
        summary: 'Can thiệp thủ công (Manual Override) thông tin hãng, mã vận đơn, địa chỉ giao',
        description: `Yêu cầu quyền SHIPPING.MANUAL_OVERRIDE (SUPPORT_STAFF hoặc ADMIN).`,
        security: [{ BearerAuth: [] }],
        parameters: [
          {
            name: 'id',
            in: 'path',
            required: true,
            description: 'Mã vận đơn hoặc Shipment ID',
            schema: { type: 'string', example: 'GHN8829103VN' },
          },
        ],
        requestBody: {
          required: false,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  carrier: { type: 'string', example: 'GHN' },
                  trackingCode: { type: 'string', example: 'GHN8829103VN' },
                  shippingAddress: {
                    type: 'string',
                    example: '12 Nguyễn Huệ, Phường Bến Nghé, Quận 1',
                  },
                  city: { type: 'string', example: 'TP. Hồ Chí Minh' },
                  status: { type: 'string', example: 'IN_TRANSIT' },
                  reason: {
                    type: 'string',
                    example: 'Điều chỉnh theo yêu cầu khiếu nại của khách hàng',
                  },
                },
              },
            },
          },
        },
        responses: {
          200: jsonResponse('Điều chỉnh thành công', {
            success: true,
            message: 'Điều chỉnh thông tin vận đơn thủ công thành công.',
            data: {
              code: 'GHN8829103VN',
              city: 'TP. Hồ Chí Minh',
              status: 'Đang giao',
            },
          }),
          401: unauthorized,
          403: forbidden,
          404: errorResponse('Không tìm thấy vận đơn', 'Shipment "GHN8829103VN" was not found.'),
        },
      },
    },
    '/api/v1/support/analytics/sla': {
      get: {
        tags: ['Support Staff / Dashboard Tổng quan'],
        summary: 'Thống kê thời gian phản hồi & tỷ lệ đạt SLA theo kỳ',
        description: `${PRIVATE} Quyền: ADMIN hoặc SUPPORT_STAFF. Truy vấn dữ liệu qua Prisma ORM trên bảng fulfillment_support_cases để vẽ biểu đồ thời gian xử lý SLA trung bình và tỷ lệ đạt SLA.`,
        security: [{ BearerAuth: [] }],
        parameters: [
          {
            name: 'from',
            in: 'query',
            required: false,
            schema: { type: 'string', example: '2026-11-01' },
          },
          {
            name: 'to',
            in: 'query',
            required: false,
            schema: { type: 'string', example: '2026-11-28' },
          },
          {
            name: 'granularity',
            in: 'query',
            required: false,
            schema: { type: 'string', enum: ['day', 'week', 'month'], example: 'day' },
          },
        ],
        responses: {
          200: jsonResponse('Thống kê SLA thành công', {
            success: true,
            data: {
              from: '2026-11-01',
              to: '2026-11-28',
              granularity: 'day',
              summary: {
                totalCases: 15,
                openCases: 4,
                resolvedCases: 11,
                onTimeResolvedCases: 10,
                overdueCases: 2,
                nearOverdueCases: 1,
                avgHandlingMinutes: 42.5,
                slaComplianceRate: 90.91,
              },
              rows: [
                {
                  period: '2026-11-28',
                  totalCases: 3,
                  resolvedCases: 2,
                  onTimeResolvedCases: 2,
                  overdueCases: 0,
                  avgHandlingMinutes: 35,
                  slaComplianceRate: 100,
                },
              ],
            },
          }),
          400: errorResponse(
            'Khoảng thời gian không hợp lệ',
            'Khoảng thời gian không hợp lệ (from phải nhỏ hơn hoặc bằng to).',
          ),
          401: unauthorized,
          403: forbidden,
        },
      },
    },
    '/api/v1/support/dashboard/summary': {
      get: {
        tags: ['Support Staff / Dashboard Tổng quan'],
        summary: 'Thống kê tổng quan ca trực Support Staff (Dashboard Summary)',
        description: `Trả về số liệu ca trực: Đang chờ xử lý, Đang xử lý, Đã giải quyết hôm nay, Vận đơn cần theo dõi và Work Queue các ca trực gần nhất.`,
        security: [{ BearerAuth: [] }],
        responses: {
          200: jsonResponse('Số liệu tổng quan ca trực', {
            success: true,
            data: {
              pendingCases: 8,
              processingCases: 5,
              resolvedToday: 17,
              flaggedShipments: 4,
              metrics: {
                highPriorityCount: 3,
                nearOverdueCount: 2,
                averageHandlingTimeMinutes: 24,
                updatedTodayCount: 2,
              },
              recentCases: [
                {
                  id: 'CS-4021',
                  type: 'Yêu cầu hoàn tiền',
                  order: 'NX-ORD-8021',
                  customer: 'Minh Anh',
                  reason: 'Sản phẩm chưa đúng mô tả',
                  priority: 'Cao',
                  age: '12 phút',
                },
              ],
            },
          }),
          401: unauthorized,
          403: forbidden,
        },
      },
    },
    '/api/v1/fulfillments/inventory': {
      get: {
        tags: ['Inventory / Quản lý tồn kho'],
        summary: 'Tra cứu tồn kho chuẩn SKU',

        description: `${PRIVATE} Dành cho SELLER và SUPPORT_STAFF (SRS 2.6, 3.6.1). Trả về dữ liệu chuẩn: { sku, productName, warehouseId, warehouseName, onHand, reserved, available } với available = onHand - reserved.`,
        security: [{ BearerAuth: [] }],
        parameters: [
          {
            name: 'sku',
            in: 'query',
            required: false,
            description: 'Lọc theo mã SKU hoặc tên sản phẩm',
            schema: { type: 'string', example: 'NX-IPHONE-15-BLUE' },
          },
          {
            name: 'warehouseId',
            in: 'query',
            required: false,
            description: 'Lọc theo kho (Mặc định: WH_001)',
            schema: { type: 'string', example: 'WH_001' },
          },
          {
            name: 'page',
            in: 'query',
            required: false,
            schema: { type: 'integer', default: 1 },
          },
          {
            name: 'limit',
            in: 'query',
            required: false,
            schema: { type: 'integer', default: 10 },
          },
        ],
        responses: {
          200: jsonResponse('Danh sách tồn kho theo SKU', {
            success: true,
            data: [
              {
                sku: 'NX-IPHONE-15-BLUE',
                productName: 'iPhone 15 128GB Xanh Lam',
                warehouseId: 'WH_001',
                warehouseName: 'Kho Tổng TP.HCM',
                onHand: 150,
                reserved: 25,
                available: 125,
                unavailableQuantity: 2,
                updatedAt: '2026-11-01T02:00:00.000Z',
              },
            ],
            pagination: { total: 1, page: 1, limit: 10, totalPages: 1 },
          }),
          401: unauthorized,
          403: forbidden,
        },
      },
    },
    '/api/v1/fulfillments/inventory/adjust': {
      post: {
        tags: ['Inventory / Quản lý tồn kho'],
        summary: 'Điều chỉnh số lượng tồn kho (STOCK_IN, STOCK_OUT, DAMAGE)',

        description: `${PRIVATE} Dành cho SELLER và ADMIN (SRS 3.6.1). Phục vụ kiểm kê thực tế tại kho, cập nhật số lượng onHand, lưu sổ cái bất biến (Inventory Ledger) và chống bán âm (ALLOW_OVERSELL: false).`,
        security: [{ BearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['sku', 'adjustmentType', 'quantity', 'reason'],
                properties: {
                  sku: { type: 'string', example: 'NX-IPHONE-15-BLUE' },
                  warehouseId: { type: 'string', example: 'WH_001' },
                  adjustmentType: {
                    type: 'string',
                    enum: ['STOCK_IN', 'STOCK_OUT', 'DAMAGE'],
                    example: 'STOCK_IN',
                  },
                  quantity: { type: 'integer', example: 20 },
                  reason: {
                    type: 'string',
                    example: 'Kiểm kê nhập bổ sung lô hàng mới vào kho',
                  },
                },
              },
            },
          },
        },
        responses: {
          200: jsonResponse('Điều chỉnh tồn kho thành công', {
            success: true,
            message: "Đã điều chỉnh tồn kho thành công theo hình thức 'STOCK_IN'.",
            data: {
              sku: 'NX-IPHONE-15-BLUE',
              productName: 'iPhone 15 128GB Xanh Lam',
              warehouseId: 'WH_001',
              warehouseName: 'Kho Tổng TP.HCM',
              onHand: 170,
              reserved: 25,
              available: 145,
            },
            ledgerId: 'led_1793472000000_abcd',
          }),
          400: errorResponse(
            'Dữ liệu không hợp lệ hoặc vượt hạn mức tồn kho',
            'Không thể xuất kho vượt quá số lượng khả dụng (ALLOW_OVERSELL: false).',
          ),
          401: unauthorized,
          403: forbidden,
        },
      },
    },
    '/api/v1/support/cases': {
      get: {
        tags: ['Support Staff / Quản lý khiếu nại'],
        summary: 'Tra cứu danh sách Ticket / Khiếu nại thực tế',

        description: `${PRIVATE} Dành cho SUPPORT_STAFF và ADMIN (SRS 2.3, 3.1.2). Thay thế toàn bộ dữ liệu mock tạm thời ở giao diện Support Dashboard.`,
        security: [{ BearerAuth: [] }],
        parameters: [
          {
            name: 'userId',
            in: 'query',
            required: false,
            description: 'Lọc theo mã người dùng',
            schema: { type: 'string', example: '01a15822-43b8-78c3-a246-16bff78bc6e8' },
          },
          {
            name: 'status',
            in: 'query',
            required: false,
            description:
              'Lọc theo trạng thái (PENDING, IN_PROGRESS, RESOLVED, REJECTED, ESCALATED)',
            schema: { type: 'string', example: 'PENDING' },
          },
          {
            name: 'priority',
            in: 'query',
            required: false,
            description: 'Lọc theo độ ưu tiên (Cao, Trung bình, Thấp)',
            schema: { type: 'string', example: 'Cao' },
          },
          {
            name: 'page',
            in: 'query',
            required: false,
            schema: { type: 'integer', default: 1 },
          },
          {
            name: 'limit',
            in: 'query',
            required: false,
            schema: { type: 'integer', default: 10 },
          },
        ],
        responses: {
          200: jsonResponse('Danh sách hồ sơ khiếu nại', {
            success: true,
            data: [
              {
                id: 'CS-4021',
                type: 'Yêu cầu hoàn tiền',
                order: 'NX-ORD-8021',
                orderId: 'ord_01hqz555abc',
                customer: 'Minh Anh',
                reason: 'Sản phẩm chưa đúng mô tả',
                priority: 'Cao',
                age: '12 phút',
                status: 'PENDING',
              },
            ],
            pagination: { total: 1, page: 1, limit: 10, totalPages: 1 },
          }),
          401: unauthorized,
          403: forbidden,
        },
      },
    },
    '/api/v1/support/cases/{id}/resolve': {
      post: {
        tags: ['Support Staff / Quản lý khiếu nại'],
        summary: 'Cập nhật kết quả giải quyết khiếu nại (Resolve Case)',

        description: `${PRIVATE} Dành cho SUPPORT_STAFF và ADMIN (SRS 2.3, 3.1.2). Duyệt (APPROVED), từ chối (REJECTED) hoặc chuyển cấp (ESCALATED) tranh chấp giữa Buyer và Seller.`,
        security: [{ BearerAuth: [] }],
        parameters: [
          {
            name: 'id',
            in: 'path',
            required: true,
            description: 'Mã hồ sơ khiếu nại',
            schema: { type: 'string', example: 'CS-4021' },
          },
        ],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['resolution', 'note'],
                properties: {
                  resolution: {
                    type: 'string',
                    enum: ['APPROVED', 'REJECTED', 'ESCALATED'],
                    example: 'APPROVED',
                  },
                  note: {
                    type: 'string',
                    example: 'Đã xác thực sản phẩm không đúng mô tả, đồng ý xử lý khiếu nại.',
                  },
                },
              },
            },
          },
        },
        responses: {
          200: jsonResponse('Cập nhật kết quả khiếu nại thành công', {
            success: true,
            message: "Đã cập nhật trạng thái khiếu nại thành 'RESOLVED'.",
            data: {
              id: 'CS-4021',
              status: 'RESOLVED',
              resolutionNote: 'Đã xác thực sản phẩm không đúng mô tả, đồng ý xử lý khiếu nại.',
            },
          }),
          400: errorResponse(
            'Dữ liệu không hợp lệ',
            'Kết quả xử lý không hợp lệ hoặc thiếu ghi chú note.',
          ),
          401: unauthorized,
          403: forbidden,
          404: errorResponse('Không tìm thấy khiếu nại', 'Hồ sơ khiếu nại không tồn tại.'),
        },
      },
    },

    '/api/v1/fulfillment/carriers/webhook': {
      post: {
        tags: ['Fulfillment & Shipping'],
        summary: 'Webhook cập nhật lộ trình vận chuyển 3PL (GHN/GHTK hoặc Simulator)',
        description:
          'Webhook được gọi tự động từ đối tác giao vận 3PL (hoặc bộ giả lập Simulator trên giao diện Support) khi tài xế shipper lấy hàng (PICKED_UP), đang giao (IN_TRANSIT) hoặc giao thành công (DELIVERED).',
        parameters: [],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['status'],
                properties: {
                  carrier: { type: 'string', example: 'GHN' },
                  tracking_code: { type: 'string', example: 'GHN8829103VN' },
                  status: {
                    type: 'string',
                    enum: ['PICKED_UP', 'IN_TRANSIT', 'OUT_FOR_DELIVERY', 'DELIVERED', 'FAILED'],
                    example: 'DELIVERED',
                  },
                  current_location: {
                    type: 'string',
                    example: 'Bưu cục Quận Bình Thạnh, TP.HCM',
                  },
                  shipper_name: { type: 'string', example: 'Nguyễn Văn Tài' },
                  shipper_phone: { type: 'string', example: '0987654321' },
                  timestamp: { type: 'string', example: '2026-11-04T15:30:00Z' },
                },
              },
            },
          },
        },
        responses: {
          200: jsonResponse('Cập nhật trạng thái vận đơn thành công', {
            success: true,
            message: 'Webhook cập nhật trạng thái vận đơn thành công.',
            data: {
              trackingCode: 'GHN8829103VN',
              status: 'DELIVERED',
              currentLocation: 'Bưu cục Quận Bình Thạnh, TP.HCM',
            },
          }),
          400: errorResponse('Dữ liệu không hợp lệ', 'Trường status là bắt buộc.'),
          404: errorResponse('Không tìm thấy vận đơn', 'Không tìm thấy vận đơn tương ứng.'),
        },
      },
    },
    '/api/v1/fulfillment/shipments/by-order/{orderId}': {
      get: {
        tags: ['Fulfillment & Shipping'],
        summary: 'Lấy chi tiết vận đơn theo mã đơn hàng (In phiếu gửi hàng & Tracking)',
        description:
          'Cung cấp đầy đủ thông tin: Mã vận đơn, mã Barcode/QR, địa chỉ kho gửi (sender), địa chỉ nhận (receiver), cước phí và timeline phục vụ in Tem Vận Đơn Điện Tử.',
        security: [{ BearerAuth: [] }],
        parameters: [
          {
            name: 'orderId',
            in: 'path',
            required: true,
            description: 'Mã đơn hàng (Order ID hoặc Order Code)',
            schema: { type: 'string', example: 'NX-ORD-8021' },
          },
        ],
        responses: {
          200: jsonResponse('Lấy chi tiết vận đơn in nhãn thành công', {
            success: true,
            data: {
              shipmentId: 'shp_01hqz222trk',
              orderId: 'NX-ORD-8021',
              trackingCode: 'GHN8829103VN',
              carrierCode: 'GHN',
              carrierName: 'Giao Hàng Nhanh',
              status: 'Đang giao',
              statusCode: 'IN_TRANSIT',
              shippingFee: 32000,
              sender: {
                name: 'Gian hàng Đối tác Nexus',
                phone: '19006868',
                warehouseName: 'Kho Tổng Nexus (WH_001)',
                address: 'Tầng 5, Tòa nhà Nexus, Quận 1, TP.HCM',
              },
              receiver: {
                name: 'Minh Anh',
                phone: '0901234567',
                address: '12 Nguyễn Huệ, Phường Bến Nghé, Quận 1, TP. Hồ Chí Minh',
              },
              timeline: [],
            },
          }),
          401: unauthorized,
          403: forbidden,
          404: errorResponse('Không tìm thấy vận đơn', 'Vận đơn cho đơn hàng này không tồn tại.'),
        },
      },
    },

    '/api/v1/support/disputes': {
      get: {
        tags: ['Support Staff / Quản lý khiếu nại'],
        summary: 'Hàng đợi phân xử tranh chấp trọng tài kẹp SLA (SRS 2.3 & 3.1.2)',
        description: `${PRIVATE} Dành cho SUPPORT_STAFF và ADMIN. Danh sách hồ sơ tranh chấp Buyer - Seller chờ phán quyết, tính toán thời hạn SLA và đối soát bằng chứng ảnh mở hộp.`,
        security: [{ BearerAuth: [] }],
        parameters: [
          {
            name: 'status',
            in: 'query',
            description: 'Trạng thái tranh chấp (PENDING, RESOLVED, REJECTED)',
            schema: { type: 'string', example: 'PENDING' },
          },
          {
            name: 'q',
            in: 'query',
            description: 'Từ khóa tìm kiếm theo mã đơn hoặc lý do tranh chấp',
            schema: { type: 'string' },
          },
        ],
        responses: {
          200: jsonResponse('Lấy danh sách tranh chấp thành công', {
            success: true,
            data: [
              {
                id: '01a15822-43b8-78c3-a246-16bff78bc6e8',
                orderCode: 'NX-ORD-8021',
                customer: 'Minh Anh',
                reason: 'Hàng vỡ hỏng màn hình khi nhận',
                priority: 'URGENT',
                status: 'PENDING',
                slaDeadline: '2026-11-10T10:00:00Z',
                slaRemainingHours: 3,
                isSlaOverdue: false,
              },
            ],
          }),
          401: unauthorized,
          403: forbidden,
        },
      },
    },

    '/api/v1/support/disputes/{caseId}/verdict': {
      post: {
        tags: ['Support Staff / Quản lý khiếu nại'],
        summary: 'Ban hành phán quyết trọng tài & trừ điểm uy tín (SRS 2.3)',
        description: `${PRIVATE} Dành cho SUPPORT_STAFF và ADMIN. Đưa ra phán quyết cuối cùng: Hoàn tiền cho Người mua (REFUND_BUYER), Bác bỏ khiếu nại (REJECT_BUYER), hoặc Yêu cầu gửi trả hàng về kho trước (REQUIRE_RETURN_FIRST). Gán bên chịu trách nhiệm (SELLER bị trừ 5 điểm uy tín).`,
        security: [{ BearerAuth: [] }],
        parameters: [
          {
            name: 'caseId',
            in: 'path',
            required: true,
            description: 'Mã hồ sơ tranh chấp',
            schema: { type: 'string', example: '01a15822-43b8-78c3-a246-16bff78bc6e8' },
          },
        ],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['decision', 'note'],
                properties: {
                  decision: {
                    type: 'string',
                    enum: ['REFUND_BUYER', 'REJECT_BUYER', 'REQUIRE_RETURN_FIRST'],
                    example: 'REFUND_BUYER',
                  },
                  liableParty: {
                    type: 'string',
                    enum: ['SELLER', 'BUYER', 'CARRIER', 'PLATFORM'],
                    example: 'SELLER',
                  },
                  refundAmount: { type: 'number', example: 1290000 },
                  note: {
                    type: 'string',
                    example:
                      'Bằng chứng ảnh mở hộp cho thấy hàng bể vỡ trước khi nhận, chấp thuận hoàn tiền.',
                  },
                },
              },
            },
          },
        },
        responses: {
          200: jsonResponse('Ban hành phán quyết thành công', {
            success: true,
            message: 'Đã ban hành phán quyết trọng tài thành công.',
            data: {
              caseId: '01a15822-43b8-78c3-a246-16bff78bc6e8',
              status: 'RESOLVED',
              decision: 'REFUND_BUYER',
              penaltyPoints: -5,
            },
          }),
          400: errorResponse('Dữ liệu không hợp lệ', 'Trường decision và note là bắt buộc.'),
          401: unauthorized,
          403: forbidden,
          404: errorResponse('Không tìm thấy ca tranh chấp', 'Dispute case not found.'),
        },
      },
    },

    '/api/v1/support/disputes/{caseId}/seller-evidence': {
      post: {
        tags: ['Seller / Khiếu nại & Tranh chấp', 'Support Staff / Quản lý khiếu nại'],
        summary: 'Người bán (Seller) nộp video đóng gói và ảnh niêm phong đối chất (FE-05 / BE-03)',
        description: `${PRIVATE} Dành cho SELLER, SUPPORT_STAFF và ADMIN. Cho phép Người bán nộp video đóng gói chèn xốp niêm phong và ảnh chụp kiện hàng bàn giao bưu tá phục vụ đối soát trọng tài phân xử tranh chấp.`,
        security: [{ BearerAuth: [] }],
        parameters: [
          {
            name: 'caseId',
            in: 'path',
            required: true,
            description: 'Mã hồ sơ tranh chấp (hoặc mã đơn hàng orderId)',
            schema: { type: 'string', example: 'CAS_01HQZ999ABC' },
          },
        ],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  videos: {
                    type: 'array',
                    items: { type: 'string' },
                    example: ['https://assets.nexus.vn/evidence/packaging_video.mp4'],
                  },
                  photos: {
                    type: 'array',
                    items: { type: 'string' },
                    example: ['https://assets.nexus.vn/evidence/box_sealed.jpg'],
                  },
                  note: {
                    type: 'string',
                    example:
                      'Shop đã đóng gói 3 lớp xốp khí dán băng dính niêm phong bàn giao GHN.',
                  },
                },
              },
            },
          },
        },
        responses: {
          200: jsonResponse('Nộp bằng chứng đóng gói thành công', {
            success: true,
            message: 'Nộp bằng chứng đóng gói thành công.',
            data: {
              caseId: 'CAS_01HQZ999ABC',
              sellerEvidence: {
                videos: ['https://assets.nexus.vn/evidence/packaging_video.mp4'],
                photos: ['https://assets.nexus.vn/evidence/box_sealed.jpg'],
                note: 'Shop đã đóng gói 3 lớp xốp khí dán băng dính niêm phong bàn giao GHN.',
                submittedAt: '2026-11-15T16:00:00.000Z',
              },
            },
          }),
          400: errorResponse(
            'Dữ liệu không hợp lệ',
            'Vui lòng cung cấp ít nhất 1 ảnh, video hoặc ghi chú đối chất.',
          ),
          401: unauthorized,
          403: forbidden,
          404: errorResponse('Không tìm thấy ca tranh chấp', 'Dispute case not found.'),
        },
      },
    },

    '/api/v1/fulfillments/shipments/{id}/request-redelivery': {
      post: {
        tags: ['Support Staff / Thao tác xử lý'],
        summary: 'Yêu cầu đơn vị vận chuyển phát lại hàng khi giao thất bại (Redelivery)',
        description: `${PRIVATE} Dành cho SUPPORT_STAFF và ADMIN. Kích hoạt phát lại đơn hàng sau khi liên lạc thành công với người nhận.`,
        security: [{ BearerAuth: [] }],
        parameters: [
          {
            name: 'id',
            in: 'path',
            required: true,
            description: 'Mã vận đơn hoặc Tracking code',
            schema: { type: 'string', example: 'shp_01hqz222trk' },
          },
        ],
        requestBody: {
          required: false,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  reason: { type: 'string', example: 'Người mua hẹn giao lại vào ngày mai.' },
                  scheduledDate: { type: 'string', example: '2026-11-10' },
                },
              },
            },
          },
        },
        responses: {
          200: jsonResponse('Yêu cầu phát lại thành công', {
            success: true,
            message: 'Đã gửi yêu cầu phát lại hàng tới đơn vị vận chuyển.',
            data: { id: 'shp_01hqz222trk', status: 'IN_TRANSIT' },
          }),
          401: unauthorized,
          403: forbidden,
          404: errorResponse('Không tìm thấy vận đơn', 'Shipment not found.'),
        },
      },
    },

    '/api/v1/fulfillments/shipments/{id}/confirm-return': {
      post: {
        tags: ['Support Staff / Thao tác xử lý'],
        summary: 'Xác nhận hàng chuyển hoàn (RTO) đã về kho Người bán thành công',
        description: `${PRIVATE} Dành cho SUPPORT_STAFF và ADMIN. Nghiệm thu hàng hoàn về kho Seller, đóng hồ sơ vận đơn và giải phóng tồn kho.`,
        security: [{ BearerAuth: [] }],
        parameters: [
          {
            name: 'id',
            in: 'path',
            required: true,
            description: 'Mã vận đơn hoặc Tracking code',
            schema: { type: 'string', example: 'shp_01hqz222trk' },
          },
        ],
        requestBody: {
          required: false,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  returnCondition: { type: 'string', example: 'Hàng nguyên seal, không móp méo.' },
                  note: { type: 'string', example: 'Đã kiểm đếm nhập kho hoàn tất.' },
                },
              },
            },
          },
        },
        responses: {
          200: jsonResponse('Xác nhận hoàn hàng thành công', {
            success: true,
            message: 'Đã xác nhận hoàn hàng về kho người bán thành công.',
            data: { id: 'shp_01hqz222trk', status: 'RETURNED' },
          }),
          401: unauthorized,
          403: forbidden,
          404: errorResponse('Không tìm thấy vận đơn', 'Shipment not found.'),
        },
      },
    },
  },
};

export const chatSpec = {
  openapi: '3.0.0',
  info: {
    title: 'Nexus - AI Chatbot, Policy FAQ & Dispute Service',
    version: '1.0.0',
    description:
      'Dịch vụ Chat đa luồng cách ly bảo mật (AI_BOT, BUYER_SELLER, BUYER_SUPPORT), tra cứu vận đơn tự động qua Tool Call, hỏi đáp chính sách có trích dẫn nguồn văn bản (Versioned Policy Grounding) và bàn giao khiếu nại kẹp khóa chống trùng Idempotency.',
  },
  servers: [{ url: '/', description: 'API Gateway (Same Origin)' }],
  components: commonComponents,
  paths: {
    '/api/v1/chat/conversations': {
      post: {
        tags: ['Chat & Conversations'],
        summary: 'Mở hoặc tìm kiếm cuộc hội thoại theo đơn hàng',
        description: `${PRIVATE} Tạo mới hoặc trả về cuộc hội thoại đã có theo orderId và channelType ('AI_BOT', 'BUYER_SELLER', 'BUYER_SUPPORT'). Tự động cô lập kênh, chống rò rỉ IDOR giữa Người mua, Người bán và Nhân viên CSKH.`,
        security: [{ BearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['orderId', 'channelType'],
                properties: {
                  orderId: { type: 'string', example: 'ord_123456789' },
                  channelType: {
                    type: 'string',
                    enum: ['AI_BOT', 'BUYER_SELLER', 'BUYER_SUPPORT'],
                    example: 'AI_BOT',
                  },
                  sellerId: { type: 'string', example: 'seller_uuid_001' },
                },
              },
            },
          },
        },
        responses: {
          200: jsonResponse('Lấy hoặc tạo phòng chat thành công', {
            success: true,
            data: {
              id: 'conv_a1b2c3d4e5f6',
              orderId: 'ord_123456789',
              channelType: 'AI_BOT',
              buyerId: 'buyer_uuid_001',
              sellerId: 'seller_uuid_001',
              createdAt: '2026-11-12T00:00:00.000Z',
              updatedAt: '2026-11-12T00:00:00.000Z',
            },
          }),
          401: unauthorized,
          403: forbidden,
        },
      },
    },
    '/api/v1/chat/conversations/{id}': {
      get: {
        tags: ['Chat & Conversations'],
        summary: 'Xem chi tiết phòng chat (Anti-IDOR Guard)',
        description: `${PRIVATE} Lấy thông tin phòng chat theo ID. Bắt buộc tài khoản gọi phải là Buyer, Seller (nếu kênh BUYER_SELLER) hoặc CSKH. Chặn hoàn toàn trường hợp Buyer khác đổi ID để đọc trộm.`,
        security: [{ BearerAuth: [] }],
        parameters: [
          {
            name: 'id',
            in: 'path',
            required: true,
            schema: { type: 'string' },
            example: 'conv_a1b2c3d4e5f6',
          },
        ],
        responses: {
          200: jsonResponse('Lấy chi tiết phòng chat thành công', {
            success: true,
            data: {
              id: 'conv_a1b2c3d4e5f6',
              orderId: 'ord_123456789',
              channelType: 'AI_BOT',
              buyerId: 'buyer_uuid_001',
            },
          }),
          401: unauthorized,
          403: errorResponse(
            'Không có quyền truy cập',
            'Forbidden: You are not authorized to view this conversation.',
          ),
          404: errorResponse('Không tìm thấy cuộc hội thoại', 'Conversation not found.'),
        },
      },
    },
    '/api/v1/chat/orders/{orderId}/conversations': {
      get: {
        tags: ['Chat & Conversations'],
        summary: 'Danh sách các phòng chat thuộc một đơn hàng',
        description: `${PRIVATE} Lấy danh sách các cuộc hội thoại liên quan đến đơn hàng mà người dùng hiện tại có thẩm quyền truy cập.`,
        security: [{ BearerAuth: [] }],
        parameters: [
          {
            name: 'orderId',
            in: 'path',
            required: true,
            schema: { type: 'string' },
            example: 'ord_123456789',
          },
        ],
        responses: {
          200: jsonResponse('Danh sách cuộc hội thoại hợp lệ', {
            success: true,
            data: [
              {
                id: 'conv_a1b2c3d4e5f6',
                orderId: 'ord_123456789',
                channelType: 'AI_BOT',
              },
            ],
          }),
          401: unauthorized,
        },
      },
    },
    '/api/v1/chat/message': {
      post: {
        tags: ['Chat & Messages'],
        summary:
          'Gửi tin nhắn trực tiếp (Hỗ trợ Fast-Path tra cứu vận đơn & Vision-Path khiếu nại kiện hàng hư hỏng)',
        description: `${PRIVATE} Task BE-03: Gửi tin nhắn chat thông minh. Cho phép truyền 'conversationId' hoặc 'orderId'. Nếu gửi kèm hình ảnh sản phẩm nứt vỡ, hệ thống AI Vision sẽ tự động giám định (GeminiDamageAssessor), tạo vé khiếu nại (EscalateDisputeUseCase) và phản hồi an ủi khách hàng kèm mã caseId.`,
        security: [{ BearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  conversationId: { type: 'string', example: 'conv_a1b2c3d4e5f6' },
                  orderId: { type: 'string', example: 'NX-ORD-8021' },
                  channelType: {
                    type: 'string',
                    enum: ['AI_BOT', 'BUYER_SELLER', 'BUYER_SUPPORT'],
                    default: 'AI_BOT',
                  },
                  content: {
                    type: 'string',
                    example: 'Shop ơi kiện hàng bị nứt vỡ màn hình to quá!',
                  },
                  attachments: {
                    type: 'array',
                    items: {
                      type: 'object',
                      properties: {
                        url: {
                          type: 'string',
                          example: 'https://cdn.nexus.vn/evidence/box-dent.png',
                        },
                        filename: { type: 'string', example: 'box-dent.png' },
                        mimeType: { type: 'string', example: 'image/png' },
                        sizeBytes: { type: 'number', example: 81920 },
                      },
                    },
                  },
                },
              },
            },
          },
        },
        responses: {
          201: jsonResponse('Gửi tin nhắn và xử lý AI thành công', {
            success: true,
            message: 'Gửi tin nhắn thành công.',
            data: {
              message: {
                id: 'msg_001',
                conversationId: 'conv_a1b2c3d4e5f6',
                senderId: 'usr_buyer_01',
                senderRole: 'BUYER',
                content: 'Shop ơi kiện hàng bị nứt vỡ màn hình to quá!',
              },
              reply: {
                id: 'msg_ai_002',
                conversationId: 'conv_a1b2c3d4e5f6',
                senderId: 'SYSTEM_AI',
                senderRole: 'AI',
                content:
                  'Chào bạn, Nexus AI rất tiếc về sự cố sản phẩm không nguyên vẹn của bạn. Hệ thống đã tự động lập hồ sơ khiếu nại mã #cs_12345...',
                metadata: {
                  model: 'gemini-1.5-flash-vision',
                  is_damaged: true,
                  caseId: 'cs_12345',
                  escalated: true,
                },
              },
            },
          }),
          401: unauthorized,
          403: forbidden,
          404: errorResponse('Không tìm thấy cuộc hội thoại', 'Conversation not found.'),
        },
      },
    },

    '/api/v1/chat/conversations/{id}/messages': {
      post: {
        tags: ['Chat & Messages'],
        summary: 'Gửi tin nhắn (Tự động kích hoạt Tool tra cứu vận đơn nếu là AI_BOT)',
        description: `${PRIVATE} Gửi tin nhắn văn bản kèm tệp đính kèm. Nếu kênh là AI_BOT và nội dung hỏi về hành trình đơn hàng, AI Tool sẽ tự động tra cứu Fulfillment Service và sinh phản hồi tự động ngay lập tức.`,
        security: [{ BearerAuth: [] }],
        parameters: [
          {
            name: 'id',
            in: 'path',
            required: true,
            schema: { type: 'string' },
            example: 'conv_a1b2c3d4e5f6',
          },
        ],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['content'],
                properties: {
                  content: { type: 'string', example: 'Đơn hàng của tôi đã giao đến đâu rồi?' },
                  attachments: {
                    type: 'array',
                    items: {
                      type: 'object',
                      properties: {
                        url: { type: 'string', example: 'https://cdn.nexus.vn/proof.jpg' },
                        fileName: { type: 'string', example: 'proof.jpg' },
                        fileType: { type: 'string', example: 'image/jpeg' },
                        fileSize: { type: 'number', example: 1048576 },
                      },
                    },
                  },
                },
              },
            },
          },
        },
        responses: {
          201: jsonResponse('Gửi tin nhắn thành công', {
            success: true,
            data: {
              userMessage: {
                id: 'msg_001',
                senderId: 'buyer_uuid_001',
                senderRole: 'BUYER',
                content: 'Đơn hàng của tôi đã giao đến đâu rồi?',
                createdAt: '2026-11-12T00:00:01.000Z',
              },
              aiReply: {
                id: 'msg_002',
                senderId: 'SYSTEM_AI_BOT',
                senderRole: 'AI_ASSISTANT',
                content:
                  'Vận đơn shp_123 đang trên đường giao. Đơn vị vận chuyển: GHN Express. Dự kiến giao: 2 ngày tới.',
                createdAt: '2026-11-12T00:00:02.000Z',
              },
            },
          }),
          401: unauthorized,
          403: forbidden,
          404: errorResponse('Không tìm thấy cuộc hội thoại', 'Conversation not found.'),
        },
      },
      get: {
        tags: ['Chat & Messages'],
        summary: 'Lấy lịch sử tin nhắn (Hỗ trợ Polling ?after=<timestamp>)',
        description: `${PRIVATE} Lấy danh sách tin nhắn trong phòng chat. Hỗ trợ query parameter 'after' để polling các tin nhắn mới nhất nhằm tối ưu tải cho client.`,
        security: [{ BearerAuth: [] }],
        parameters: [
          {
            name: 'id',
            in: 'path',
            required: true,
            schema: { type: 'string' },
            example: 'conv_a1b2c3d4e5f6',
          },
          {
            name: 'after',
            in: 'query',
            required: false,
            schema: { type: 'string' },
            example: '2026-11-12T00:00:00.000Z',
          },
        ],
        responses: {
          200: jsonResponse('Lấy tin nhắn thành công', {
            success: true,
            data: [
              {
                id: 'msg_001',
                senderId: 'buyer_uuid_001',
                senderRole: 'BUYER',
                content: 'Đơn hàng của tôi đã giao đến đâu rồi?',
                createdAt: '2026-11-12T00:00:01.000Z',
              },
            ],
          }),
          401: unauthorized,
          403: forbidden,
        },
      },
    },
    '/api/v1/chat/faq': {
      post: {
        tags: ['Policy FAQ & Knowledge'],
        summary: 'Tra cứu câu hỏi chính sách có trích dẫn văn bản (Grounded Citations)',
        description: `${PUBLIC} Tra cứu quy chế nền tảng (Đấu giá, Trả hàng, Giao hàng) theo phiên bản. Phân biệt rõ chính sách mặc định và chính sách áp dụng thực tế. Tự động trả về truthful fallback nếu thiếu căn cứ.`,
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['query'],
                properties: {
                  query: { type: 'string', example: 'Tôi bị mất cọc đấu giá khi nào?' },
                  category: { type: 'string', example: 'AUCTION' },
                },
              },
            },
          },
        },
        responses: {
          200: jsonResponse('Trả lời có dẫn chứng', {
            success: true,
            data: {
              question: 'Tôi bị mất cọc đấu giá khi nào?',
              answer:
                'Người thắng đấu giá có 24h để thanh toán. Quá 24h không thanh toán sẽ hủy tư cách mua và tịch thu tiền cọc.',
              citations: [
                {
                  code: 'AUCTION_WIN_PAYMENT_DEADLINE',
                  title: 'Thời hạn thanh toán đấu giá',
                  article: 'Điều 4.2 - Quy chế Đấu giá v1.2',
                  version: 'v1.2',
                  content:
                    'Người thắng đấu giá có tối đa 24 giờ kể từ thời điểm chốt phiên để hoàn tất thanh toán.',
                },
              ],
              isGrounded: true,
              canEscalate: false,
            },
          }),
        },
      },
    },
    '/api/v1/chat/policies': {
      get: {
        tags: ['Policy FAQ & Knowledge'],
        summary: 'Danh sách các quy chế nền tảng đang kích hoạt',
        description: `${PUBLIC} Lấy toàn bộ các điều khoản quy chế, phiên bản hiệu lực và tham số cấu hình phục vụ giải quyết khiếu nại.`,
        responses: {
          200: jsonResponse('Danh sách chính sách hiệu lực', {
            success: true,
            data: [
              {
                code: 'AUCTION_WIN_PAYMENT_DEADLINE',
                title: 'Thời hạn thanh toán đấu giá',
                articleReference: 'Điều 4.2 - Quy chế Đấu giá v1.2',
                version: 'v1.2',
                isActive: true,
              },
            ],
          }),
        },
      },
    },
    '/api/v1/chat/escalate': {
      post: {
        tags: ['Dispute Escalation'],
        summary: 'Bàn giao khiếu nại kẹp khóa chống trùng Idempotency sang CSKH',
        description: `${PRIVATE} Tạo hồ sơ khiếu nại đơn hàng (hàng vỡ, sai mẫu mã, hư hỏng) kẹp khóa Idempotency Key (qua Redis / Cache). Ngăn chặn tạo case trùng lặp khi mạng gián đoạn retry. Tự động kiểm tra định dạng và dung lượng đính kèm (<= 20MB, JPG/PNG/WEBP/MP4).`,
        security: [{ BearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['orderId', 'reason', 'idempotencyKey'],
                properties: {
                  orderId: { type: 'string', example: 'ord_123456789' },
                  reason: { type: 'string', example: 'Hàng nhận bị nứt vỡ mặt kính khi mở hộp.' },
                  idempotencyKey: { type: 'string', example: 'idemp-req-789-retry-1' },
                  attachments: {
                    type: 'array',
                    items: {
                      type: 'object',
                      properties: {
                        url: { type: 'string', example: 'https://cdn.nexus.vn/broken-box.jpg' },
                        fileName: { type: 'string', example: 'broken-box.jpg' },
                        fileType: { type: 'string', example: 'image/jpeg' },
                        fileSize: { type: 'number', example: 5242880 },
                      },
                    },
                  },
                },
              },
            },
          },
        },
        responses: {
          201: jsonResponse('Tạo case khiếu nại thành công', {
            success: true,
            data: {
              caseId: 'dsp_1710123456789_a1b2c3',
              orderId: 'ord_123456789',
              buyerId: 'buyer_uuid_001',
              status: 'OPEN',
              isDuplicateRequest: false,
              assignedDepartment: 'SUPPORT_DISPUTE_TIER_1',
              supportQueue: 'DISPUTE_ESCALATION_QUEUE',
              message: 'Hồ sơ khiếu nại đã được chuyển giao thành công cho Support Staff.',
            },
          }),
          200: jsonResponse('Đã tồn tại case với Idempotency Key này (Chống trùng lặp)', {
            success: true,
            data: {
              caseId: 'dsp_1710123456789_a1b2c3',
              orderId: 'ord_123456789',
              isDuplicateRequest: true,
              message: 'Yêu cầu khiếu nại đã được tiếp nhận trước đó, không tạo trùng hồ sơ.',
            },
          }),
          400: errorResponse(
            'Đính kèm không hợp lệ hoặc thiếu dữ liệu',
            'File proof exceeds maximum limit of 20MB.',
          ),
          401: unauthorized,
        },
      },
    },
    '/api/v1/chat/dispute/analyze-evidence': {
      post: {
        tags: ['Dispute Escalation', 'AI Copilot Arbiter'],
        summary: 'Thẩm định đối soát bằng chứng tranh chấp bằng AI Copilot Arbiter (Task BE-05)',
        description: `${PRIVATE} Đối chiếu chéo bằng chứng giữa Người mua (Buyer Claim & Evidence) và Người bán (Seller Defense & Evidence) qua Gemini 1.5 Flash. Trả về kết luận lỗi (fault), độ tin cậy (confidence), phân tích (reasoning), khuyến nghị (recommendation) và gợi ý phán quyết 4 trường tự động map vào Modal của Support Staff.`,
        security: [{ BearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  disputeId: { type: 'string', example: 'CS-4021' },
                  orderId: { type: 'string', example: 'ord_01hqz555abc' },
                  orderAmount: { type: 'number', example: 550000 },
                  disputeReason: {
                    type: 'string',
                    example: 'Sản phẩm giao vỡ màn hình, nứt bể khi nhận',
                  },
                  buyerEvidence: {
                    type: 'object',
                    properties: {
                      photos: {
                        type: 'array',
                        items: { type: 'string' },
                        example: ['https://assets.nexus.vn/screen_broken.jpg'],
                      },
                      note: {
                        type: 'string',
                        example: 'Khi mở hộp sản phẩm thì màn hình đã nứt hoàn toàn.',
                      },
                    },
                  },
                  sellerEvidence: {
                    type: 'object',
                    properties: {
                      videos: {
                        type: 'array',
                        items: { type: 'string' },
                        example: ['https://assets.nexus.vn/pack_video.mp4'],
                      },
                      photos: { type: 'array', items: { type: 'string' } },
                      note: {
                        type: 'string',
                        example:
                          'Shop đã dán tem niêm phong và bọc chống sốc 3 lớp trước khi giao.',
                      },
                    },
                  },
                },
              },
            },
          },
        },
        responses: {
          200: jsonResponse('Thẩm định đối soát bằng chứng thành công', {
            success: true,
            data: {
              fault: 'LOGISTICS_DAMAGE',
              confidence: 0.88,
              recommendation:
                'Áp dụng Quỹ Bảo Hiểm Vận Chuyển: Hoàn 100% tiền cọc cho Buyer và thanh toán cho Seller.',
              reasoning:
                'Ảnh của khách cho thấy màn hình vỡ dạng va đập. Video của Shop chứng minh lúc giao hàng còn nguyên tem niêm phong.',
              suggestedVerdict: {
                decision: 'REFUND_BUYER',
                liableParty: 'CARRIER',
                refundAmount: 550000,
                note: 'AI Phán Quyết [LOGISTICS_DAMAGE - Độ tin cậy 88%]: Hư hỏng va đập trong quá trình vận chuyển. Kích hoạt Quỹ Bảo Hiểm Vận Chuyển Nexus bồi thường.',
              },
            },
          }),
          401: unauthorized,
        },
      },
    },
  },
};
