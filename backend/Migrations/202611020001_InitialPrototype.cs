using System.Reflection;
using System.Text;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using QuanLyDuAn.Api.Data;

namespace QuanLyDuAn.Api.Migrations;

[DbContext(typeof(AppDbContext))]
[Migration("202611020001_InitialPrototype")]
public sealed class InitialPrototype : Migration
{
    private const string SchemaResource = "QuanLyDuAn.Api.Migrations.Sql.202611020001_InitialPrototype.sql";

    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.Sql(ReadSchema());
    }

    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.Sql("""
            DROP TABLE task_commits;
            DROP TABLE github_pushes;
            DROP TABLE github_commits;
            DROP TABLE github_deliveries;
            DROP TABLE github_repositories;
            DROP TABLE task_status_history;
            DROP TABLE tasks;
            DROP TABLE sprints;
            DROP TABLE project_members;
            DROP TABLE projects;
            DROP TABLE workspace_members;
            DROP TABLE workspaces;
            DROP TABLE sessions;
            DROP TABLE users;
            """);
    }

    private static string ReadSchema()
    {
        using var stream = typeof(InitialPrototype).Assembly.GetManifestResourceStream(SchemaResource)
            ?? throw new InvalidOperationException($"Không tìm thấy migration resource: {SchemaResource}");
        using var reader = new StreamReader(stream, Encoding.UTF8);
        return reader.ReadToEnd();
    }
}