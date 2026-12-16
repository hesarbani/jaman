using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Jaman.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class BackupJobs : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "BackupJobs",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    SourceId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    Kind = table.Column<string>(type: "nvarchar(10)", maxLength: 10, nullable: false),
                    State = table.Column<string>(type: "nvarchar(12)", maxLength: 12, nullable: false),
                    Active = table.Column<int>(type: "int", nullable: true),
                    ActorId = table.Column<string>(type: "nvarchar(80)", nullable: true),
                    SessionId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    Reason = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: false),
                    CreatedUtc = table.Column<DateTime>(type: "datetime2", nullable: false),
                    StartedUtc = table.Column<DateTime>(type: "datetime2", nullable: true),
                    FinishedUtc = table.Column<DateTime>(type: "datetime2", nullable: true),
                    Encrypted = table.Column<bool>(type: "bit", nullable: false),
                    SetId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    Bytes = table.Column<long>(type: "bigint", nullable: true),
                    Failure = table.Column<string>(type: "nvarchar(40)", maxLength: 40, nullable: true),
                    Target = table.Column<string>(type: "nvarchar(80)", maxLength: 80, nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_BackupJobs", x => x.Id);
                    table.CheckConstraint("CK_BackupJobs_State", "[Kind] IN ('full','test','restore') AND (([Kind]='full' AND [SourceId] IS NULL) OR ([Kind]<>'full' AND [SourceId] IS NOT NULL)) AND (([State] IN ('queued','running') AND [Active] IS NOT NULL AND [Active]=1) OR ([State] IN ('prepared','done','failed') AND [Active] IS NULL)) AND ([State]<>'done' OR ([FinishedUtc] IS NOT NULL AND [SetId] IS NOT NULL AND [Bytes]>0 AND [Bytes] IS NOT NULL))");
                    table.ForeignKey(
                        name: "FK_BackupJobs_BackupJobs_SourceId",
                        column: x => x.SourceId,
                        principalTable: "BackupJobs",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_BackupJobs_Users_ActorId",
                        column: x => x.ActorId,
                        principalTable: "Users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "IX_BackupJobs_Active",
                table: "BackupJobs",
                column: "Active",
                unique: true,
                filter: "[Active] IS NOT NULL");

            migrationBuilder.CreateIndex(
                name: "IX_BackupJobs_ActorId",
                table: "BackupJobs",
                column: "ActorId");

            migrationBuilder.CreateIndex(
                name: "IX_BackupJobs_CreatedUtc",
                table: "BackupJobs",
                column: "CreatedUtc");

            migrationBuilder.CreateIndex(
                name: "IX_BackupJobs_SourceId",
                table: "BackupJobs",
                column: "SourceId");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "BackupJobs");
        }
    }
}
