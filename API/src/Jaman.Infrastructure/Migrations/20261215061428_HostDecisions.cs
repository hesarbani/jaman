using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Jaman.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class HostDecisions : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "HostDecisions",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    HostId = table.Column<string>(type: "nvarchar(80)", nullable: false),
                    ActorId = table.Column<string>(type: "nvarchar(80)", nullable: false),
                    Reason = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: false),
                    Revision = table.Column<int>(type: "int", nullable: false),
                    Suspended = table.Column<bool>(type: "bit", nullable: false),
                    AtUtc = table.Column<DateTime>(type: "datetime2", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_HostDecisions", x => x.Id);
                    table.CheckConstraint("CK_HostDecisions", "[Revision] > 0 AND [ActorId] <> [HostId] AND [Reason] <> ''");
                    table.ForeignKey(
                        name: "FK_HostDecisions_HostProfiles_HostId",
                        column: x => x.HostId,
                        principalTable: "HostProfiles",
                        principalColumn: "UserId",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_HostDecisions_Users_ActorId",
                        column: x => x.ActorId,
                        principalTable: "Users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "IX_HostDecisions_ActorId",
                table: "HostDecisions",
                column: "ActorId");

            migrationBuilder.CreateIndex(
                name: "IX_HostDecisions_HostId_Revision",
                table: "HostDecisions",
                columns: new[] { "HostId", "Revision" },
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "HostDecisions");
        }
    }
}
