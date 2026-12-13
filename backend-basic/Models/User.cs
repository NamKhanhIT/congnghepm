using System.ComponentModel.DataAnnotations.Schema;

namespace QuanLyDuAn.Basic.Models;

// Bảng users: chỉ lấy vài cột cần dùng, các cột khác (mật khẩu, avatar...) bỏ qua
[Table("users")]
public class User
{
    [Column("id")] public Guid Id { get; set; }
    [Column("email")] public string Email { get; set; } = "";
    [Column("full_name")] public string FullName { get; set; } = "";
}
