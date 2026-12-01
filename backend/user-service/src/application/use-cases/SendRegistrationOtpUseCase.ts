import crypto from 'node:crypto';
import { IUserRepository } from '../../domain/repositories/IUserRepository';
import { UserAlreadyExistsException } from '../../domain/exceptions/UserAlreadyExistsException';
import { OtpRateLimitException } from '../../domain/exceptions/OtpRateLimitException';
import { RedisOtpStore } from '../../infrastructure/cache/RedisOtpStore';
import { NotificationClient } from '../../infrastructure/notifications/NotificationClient';

export class SendRegistrationOtpUseCase {
  constructor(
    private readonly userRepository: IUserRepository,
    private readonly otpStore: RedisOtpStore,
    private readonly notificationClient: NotificationClient,
  ) {}

  public async execute(
    email: string,
    fullName?: string,
    phone?: string,
  ): Promise<{ success: boolean; message: string; devOtp?: string }> {
    if (!email || !email.trim()) {
      throw new Error('Email không được để trống.');
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    const normalizedEmail = email.trim().toLowerCase();
    if (!emailRegex.test(normalizedEmail)) {
      throw new Error('Định dạng email không hợp lệ.');
    }

    // 1. Kiểm tra tài khoản đã tồn tại hay chưa (cả Email lẫn Số điện thoại nếu truyền kèm)
    const existing = await this.userRepository.findByEmail(normalizedEmail);
    if (existing) {
      throw new UserAlreadyExistsException('Email này đã được đăng ký trong hệ thống.');
    }

    if (phone && phone.trim()) {
      const cleanedPhone = phone.trim().replace(/[\s.-]/g, '');
      const vnPhoneRegex = /^(0|\+84)(3|5|7|8|9)[0-9]{8}$/;
      if (!vnPhoneRegex.test(cleanedPhone)) {
        throw new Error(
          'Số điện thoại không đúng định dạng di động Việt Nam (10 số, bắt đầu bằng 03, 05, 07, 08 hoặc 09).',
        );
      }
      const normalizedPhone = cleanedPhone.startsWith('+84')
        ? '0' + cleanedPhone.slice(3)
        : cleanedPhone;
      if (this.userRepository.findByPhone) {
        const existingPhone = await this.userRepository.findByPhone(normalizedPhone);
        if (existingPhone) {
          throw new UserAlreadyExistsException(
            'Số điện thoại này đã được đăng ký cho tài khoản khác. Vui lòng dùng số khác.',
          );
        }
      }
    }

    // 2. Kiểm tra Cooldown (mỗi email chỉ được yêu cầu lại sau 60 giây)
    const cooldown = await this.otpStore.checkCooldown(normalizedEmail);
    if (!cooldown.allowed) {
      throw new OtpRateLimitException(
        `Vui lòng đợi ${cooldown.remainingSeconds} giây trước khi yêu cầu gửi lại mã OTP mới.`,
        cooldown.remainingSeconds,
      );
    }

    // 3. Kiểm tra Rate Limiting (tối đa 5 lần gửi OTP / 1 giờ cho mỗi email)
    const rateLimit = await this.otpStore.checkAndIncrementRateLimit(normalizedEmail, 5, 3600);
    if (!rateLimit.allowed) {
      throw new OtpRateLimitException(
        `Bạn đã yêu cầu gửi OTP quá 5 lần trong vòng 1 giờ. Vui lòng thử lại sau ${rateLimit.remainingMinutes} phút.`,
        rateLimit.remainingMinutes * 60,
      );
    }

    // 4. Sinh mã OTP 6 số ngẫu nhiên
    const otpCode = crypto.randomInt(100000, 1000000).toString();

    // 5. Lưu OTP vào Redis với thời hạn 5 phút (300 giây)
    await this.otpStore.saveOtp(normalizedEmail, otpCode, 300);

    // 6. Kích hoạt Cooldown 60 giây cho email này
    await this.otpStore.setCooldown(normalizedEmail, 60);

    // 7. Bắn email qua Notification Service (HTTPS API / Gmail SMTP)
    const emailSent = await this.notificationClient.sendOtpEmail(
      normalizedEmail,
      otpCode,
      fullName,
    );
    const allowDemoFallback = process.env.ALLOW_DEMO_OTP_FALLBACK === 'true';
    if (!emailSent && process.env.NODE_ENV !== 'test' && !allowDemoFallback) {
      throw new Error(
        'Không thể gửi email OTP. Trên Render Free, cổng SMTP bị chặn — hãy cấu hình BREVO_API_KEY / RESEND_API_KEY hoặc bật ALLOW_DEMO_OTP_FALLBACK=true.',
      );
    }

    const response: { success: boolean; message: string; devOtp?: string } = {
      success: true,
      message:
        !emailSent && allowDemoFallback
          ? 'Dịch vụ gửi mail chưa khả dụng trên gói miễn phí; vui lòng nhập mã OTP thử nghiệm hiển thị bên dưới để tiếp tục (hiệu lực 5 phút).'
          : 'Mã xác thực OTP đã được gửi đến hòm thư Gmail của bạn. Vui lòng kiểm tra hộp thư (kể cả mục Spam).',
    };

    // Chỉ xuất devOtp khi test tự động, dev local bật EXPOSE_DEV_OTP, hoặc operator bật ALLOW_DEMO_OTP_FALLBACK khi mail lỗi
    if (
      process.env.NODE_ENV === 'test' ||
      (process.env.NODE_ENV === 'development' && process.env.EXPOSE_DEV_OTP === 'true') ||
      (allowDemoFallback && !emailSent)
    ) {
      response.devOtp = otpCode;
    }

    return response;
  }
}
