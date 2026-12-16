using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Jaman.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class BookingDisputes : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "Disputes",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    BookingId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    GuestId = table.Column<string>(type: "nvarchar(80)", nullable: false),
                    HostId = table.Column<string>(type: "nvarchar(80)", nullable: false),
                    OpenedBy = table.Column<string>(type: "nvarchar(80)", maxLength: 80, nullable: false),
                    Category = table.Column<string>(type: "nvarchar(24)", maxLength: 24, nullable: false),
                    Subject = table.Column<string>(type: "nvarchar(140)", maxLength: 140, nullable: false),
                    AssigneeId = table.Column<string>(type: "nvarchar(80)", nullable: true),
                    State = table.Column<string>(type: "nvarchar(16)", maxLength: 16, nullable: false),
                    Priority = table.Column<string>(type: "nvarchar(12)", maxLength: 12, nullable: false),
                    Outcome = table.Column<string>(type: "nvarchar(24)", maxLength: 24, nullable: true),
                    AmountIrr = table.Column<long>(type: "bigint", nullable: true),
                    Revision = table.Column<int>(type: "int", nullable: false),
                    CreatedUtc = table.Column<DateTime>(type: "datetime2", nullable: false),
                    UpdatedUtc = table.Column<DateTime>(type: "datetime2", nullable: false),
                    DueUtc = table.Column<DateTime>(type: "datetime2", nullable: false),
                    ClosedUtc = table.Column<DateTime>(type: "datetime2", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Disputes", x => x.Id);
                    table.CheckConstraint("CK_Disputes", "[Revision]>0 AND [Priority] IN ('normal','high','urgent') AND [State] IN ('open','review','guest','host','finance','resolved','appeal') AND (([State]='resolved' AND [ClosedUtc] IS NOT NULL) OR ([State]<>'resolved' AND [ClosedUtc] IS NULL)) AND ([AmountIrr] IS NULL OR [AmountIrr]>0) AND [OpenedBy] IN ([GuestId],[HostId])");
                    table.ForeignKey(
                        name: "FK_Disputes_Bookings_BookingId",
                        column: x => x.BookingId,
                        principalTable: "Bookings",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_Disputes_Users_AssigneeId",
                        column: x => x.AssigneeId,
                        principalTable: "Users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_Disputes_Users_GuestId",
                        column: x => x.GuestId,
                        principalTable: "Users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_Disputes_Users_HostId",
                        column: x => x.HostId,
                        principalTable: "Users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "DisputeEvents",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    DisputeId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Revision = table.Column<int>(type: "int", nullable: false),
                    ActorId = table.Column<string>(type: "nvarchar(80)", nullable: false),
                    Role = table.Column<string>(type: "nvarchar(16)", maxLength: 16, nullable: false),
                    Action = table.Column<string>(type: "nvarchar(24)", maxLength: 24, nullable: false),
                    Body = table.Column<string>(type: "nvarchar(2000)", maxLength: 2000, nullable: false),
                    State = table.Column<string>(type: "nvarchar(16)", maxLength: 16, nullable: false),
                    Outcome = table.Column<string>(type: "nvarchar(24)", maxLength: 24, nullable: true),
                    Reference = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: true),
                    AmountIrr = table.Column<long>(type: "bigint", nullable: true),
                    AtUtc = table.Column<DateTime>(type: "datetime2", nullable: false),
                    Evidence = table.Column<byte[]>(type: "varbinary(max)", maxLength: 36864, nullable: true),
                    Digest = table.Column<string>(type: "nvarchar(64)", maxLength: 64, nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_DisputeEvents", x => x.Id);
                    table.CheckConstraint("CK_DisputeEvents", "[Revision]>0 AND [Role] IN ('guest','host','admin') AND (([Evidence] IS NULL AND [Digest] IS NULL) OR ([Evidence] IS NOT NULL AND [Digest] IS NOT NULL))");
                    table.ForeignKey(
                        name: "FK_DisputeEvents_Disputes_DisputeId",
                        column: x => x.DisputeId,
                        principalTable: "Disputes",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_DisputeEvents_Users_ActorId",
                        column: x => x.ActorId,
                        principalTable: "Users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "IX_DisputeEvents_ActorId",
                table: "DisputeEvents",
                column: "ActorId");

            migrationBuilder.CreateIndex(
                name: "IX_DisputeEvents_DisputeId_Revision",
                table: "DisputeEvents",
                columns: new[] { "DisputeId", "Revision" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_Disputes_AssigneeId",
                table: "Disputes",
                column: "AssigneeId");

            migrationBuilder.CreateIndex(
                name: "IX_Disputes_BookingId_Category",
                table: "Disputes",
                columns: new[] { "BookingId", "Category" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_Disputes_GuestId_UpdatedUtc",
                table: "Disputes",
                columns: new[] { "GuestId", "UpdatedUtc" });

            migrationBuilder.CreateIndex(
                name: "IX_Disputes_HostId_UpdatedUtc",
                table: "Disputes",
                columns: new[] { "HostId", "UpdatedUtc" });

            migrationBuilder.CreateIndex(
                name: "IX_Disputes_State_DueUtc",
                table: "Disputes",
                columns: new[] { "State", "DueUtc" });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "DisputeEvents");

            migrationBuilder.DropTable(
                name: "Disputes");
        }
    }
}
